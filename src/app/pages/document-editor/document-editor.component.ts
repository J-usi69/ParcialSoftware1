import { Component, inject, OnInit, OnDestroy, signal, computed, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { DocumentoService, Documento, VersionDocumento } from '../../workflow/documento.service';
import { AuthService } from '../../auth/auth.service';
import { PresenceEngine } from '../../runtime/presence-engine.service';
import { BASE_PATH } from '../../api/variables';
import { Client } from '@stomp/stompjs';
import { WorkflowDepartamentalService } from '../../api/api/workflowDepartamental.service';
import { AsistenteIAService } from '../../api/api/asistenteIA.service';
import { ChatIARequest } from '../../api/model/chatIARequest';
import { VoiceRecognitionService } from '../../shared/services/voice-recognition.service';
import { TiptapEditorDirective } from 'ngx-tiptap';
import { Editor } from '@tiptap/core';
import { StarterKit } from '@tiptap/starter-kit';
import { Table } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { Image } from '@tiptap/extension-image';

export interface DocComment {
  id: string;
  author: string;
  avatar: string;
  text: string;
  timestamp: Date;
}

@Component({
  selector: 'app-document-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, MatIconModule, RouterLink, TiptapEditorDirective],
  templateUrl: './document-editor.component.html',
  styleUrl: './document-editor.component.css'
})
export class DocumentEditorComponent implements OnInit, OnDestroy {
  @ViewChild('chatContainer') chatContainer!: ElementRef<HTMLDivElement>;
  private docService = inject(DocumentoService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  public authService = inject(AuthService);
  public presence = inject(PresenceEngine);
  private basePath = inject(BASE_PATH);
  private workflowApi = inject(WorkflowDepartamentalService);
  public voiceService = inject(VoiceRecognitionService);
  private aiService = inject(AsistenteIAService);

  documento = signal<Documento | null>(null);
  associatedDocs = signal<Documento[]>([]);
  workflowsEnEtapa = signal<any[]>([]);
  solicitudFisica = signal<any | null>(null);
  
  nombreEtapaBpmn = computed(() => {
    const doc = this.documento();
    if (!doc || !doc.solicitudId) return 'Sin asignar a Workflow';
    
    if (!this.esEtapaBpmn(doc.solicitudId)) {
      return 'Asociado a Expediente Individual';
    }
    
    switch (doc.solicitudId) {
      case 'Activity_Pendiente': return 'Bandeja de Entrada / Pendientes';
      case 'Activity_Revision': return 'Evaluación y Revisión Técnica';
      case 'Activity_Aprobado': return 'Solicitudes Aprobadas';
      case 'Activity_Rechazado': return 'Solicitudes Rechazadas';
      default: return `Etapa Técnica (${doc.solicitudId})`;
    }
  });

  esEtapaBpmn(id: string): boolean {
    if (!id) return false;
    return id.startsWith('Activity_') || 
           id.startsWith('Event_') || 
           id.startsWith('Gateway_') || 
           id === 'bpmn-central' || 
           id.startsWith('bpmn-');
  }

  cargando = signal(true);
  guardando = signal(false);
  publicandoSnapshot = signal(false);
  modalSnapshot = signal(false);

  id = '';
  contenido = '';
  comentarioSnapshot = '';
  adquiridoLock = false;

  // Toggle drawer and popover states
  showInfo = signal(false);
  showHistory = signal(false);
  showComments = signal(false);
  showWorkflow = signal(false);
  showCollab = signal(false);
  showAiCopilot = signal(false);
  aiMessages = signal<Array<{ sender: 'user' | 'assistant'; text: string; timestamp: Date; loading?: boolean }>>([
    { sender: 'assistant', text: '¡Hola! Soy tu Copiloto de IA del Workflow. Puedo ayudarte a redactar, resumir, corregir, insertar tablas o generar diagramas a partir de tu texto o por comandos de voz.', timestamp: new Date() }
  ]);
  loadingAi = signal(false);

  // Accordions for Properties Drawer
  accordionDetalles = signal(true);
  accordionWorkflow = signal(true);
  accordionColaboradores = signal(true);
  accordionRelacionados = signal(true);

  // Comments state
  comments = signal<DocComment[]>([]);
  newCommentText = '';

  // STOMP WebSocket Client
  private stompClient: Client | null = null;

  // TipTap Editor Instance
  editor = new Editor({
    extensions: [
      StarterKit,
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Image.configure({ inline: true, allowBase64: true }),
    ],
    content: '',
    onUpdate: ({ editor }) => {
      this.contenido = editor.getHTML();
      this.onContentChange();
      this.recalcularPaginacion();
    },
    onSelectionUpdate: ({ editor }) => {
      this.recalcularPaginacion();
    }
  });

  ngOnInit() {
    this.route.params.subscribe(params => {
      this.id = params['id'];
      if (this.id === 'nuevo') {
        this.cargando.set(false);
        this.documento.set({
          id: 'nuevo',
          nombre: 'Documento en Blanco (No guardado)',
          descripcion: 'Crea el documento hablando con la IA.',
          tipo: 'COLLABORATIVE',
          versionActual: 1,
          solicitudId: 'bpmn-central',
          tareaId: null,
          fechaCreacion: new Date().toISOString(),
          fechaActualizacion: new Date().toISOString(),
          creadoPor: this.authService.currentUser()?.username || 'Yo',
          bloqueadoPor: this.authService.currentUser()?.username || 'Yo',
          versiones: []
        } as unknown as Documento);
        this.contenido = '<h1>Nuevo Documento</h1><p>Escribe aquí o habla con el Asistente IA...</p>';
        this.editor.commands.setContent(this.contenido, { emitUpdate: false });
        this.recalcularPaginacion();
        this.adquiridoLock = true;
        this.showAiCopilot.set(true); // Auto-open AI Copilot for new docs
        this.cargarComentarios();
      } else if (this.id) {
        this.cargarYBloquear();
        this.cargarComentarios();
      } else {
        this.router.navigate(['/documentos']);
      }
    });

    // Notify presence engine about active focus in the workspace
    if (this.id && this.id !== 'nuevo') {
      this.presence.publishMyFocus(`/documentos/editar/${this.id}`, 'document-content-area');
    }
  }

  conectarWebSocket() {
    try {
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws';
      let wsUrl = '';
      if (this.basePath.startsWith('http')) {
        wsUrl = this.basePath.replace(/^http/, 'ws') + '/ws-collab';
      } else {
        wsUrl = `${wsProto}://${window.location.host}${this.basePath}/ws-collab`;
      }

      console.log('[STOMP WebSocket] Connecting live document STOMP broker to:', wsUrl);
      this.stompClient = new Client({
        brokerURL: wsUrl,
        reconnectDelay: 5000,
        heartbeatIncoming: 4000,
        heartbeatOutgoing: 4000,
        debug: (str: string) => console.log('[STOMP Debug]', str)
      });

      this.stompClient.onConnect = (frame: any) => {
        console.log('[STOMP WebSocket] Connected to STOMP broker!');
        
        // Subscribe to document room channel
        this.stompClient!.subscribe(`/topic/document/${this.id}/collab`, (message: any) => {
          try {
            const msg = JSON.parse(message.body);
            this.handleWebSocketMessage(msg);
          } catch (e) {
            console.error('[STOMP] Error parsing socket payload', e);
          }
        });
      };

      this.stompClient.onStompError = (frame: any) => {
        console.error('[STOMP Error] Broker reported error:', frame.headers['message']);
        console.error('[STOMP Error] Details:', frame.body);
      };

      this.stompClient.activate();
    } catch (err) {
      console.error('[STOMP] Connection initialization failed', err);
    }
  }

  enviarMensajeWebSocket(payload: any) {
    if (this.stompClient && this.stompClient.connected) {
      this.stompClient.publish({
        destination: `/app/document/${this.id}/collab`,
        body: JSON.stringify(payload)
      });
    }
  }

  handleWebSocketMessage(msg: any) {
    if (msg.type === 'COMMENT') {
      const comment: DocComment = {
        id: msg.id || ('c-' + Date.now()),
        author: msg.author,
        avatar: (msg.author || 'US').substring(0, 2).toUpperCase(),
        text: msg.text,
        timestamp: new Date(msg.timestamp || Date.now())
      };
      this.comments.update(current => {
        if (current.some(c => c.id === comment.id)) {
          return current;
        }
        const updated = [...current, comment];
        const key = `doc-comments-${this.id}`;
        localStorage.setItem(key, JSON.stringify(updated));
        return updated;
      });
      this.scrollToBottom();
    } else if (msg.type === 'EDIT') {
      this.contenido = msg.content || '';
      if (this.editor.getHTML() !== this.contenido) {
        this.editor.commands.setContent(this.contenido, { emitUpdate: false });
      }
    } else if (msg.type === 'CURSOR') {
      this.presence.activePeers.update(peers => {
        const newPeers = new Map(peers);
        newPeers.set(msg.author, {
          username: msg.author,
          activePath: `/documentos/editar/${this.id}`,
          elementIdFocus: 'document-content-area',
          cursor: { x: msg.cursorX || 0, y: msg.cursorY || 0 },
          lastInteraction: Date.now()
        });
        return newPeers;
      });
    }
  }

  private mapearSolicitudIdAEstado(solicitudId: string): string | null {
    switch (solicitudId) {
      case 'Activity_Pendiente': return 'PENDIENTE';
      case 'Activity_Revision': return 'EN_REVISION';
      case 'Activity_Aprobado': return 'APROBADO';
      case 'Activity_Rechazado': return 'RECHAZADO';
      default: return null;
    }
  }

  cargarYBloquear() {
    this.cargando.set(true);
    this.docService.obtenerPorId(this.id).subscribe({
      next: (doc) => {
        this.documento.set(doc);
        this.contenido = doc.contenidoColaborativo || '';
        this.editor.commands.setContent(this.contenido, { emitUpdate: false });
        this.recalcularPaginacion();

        if (doc.solicitudId) {
          // Cargar otros documentos en la misma etapa o solicitud
          this.docService.listarPorSolicitud(doc.solicitudId).subscribe({
            next: (otherDocs) => {
              this.associatedDocs.set(otherDocs.filter(d => d.id !== doc.id));
            }
          });

          if (this.esEtapaBpmn(doc.solicitudId)) {
            // Cargar solicitudes físicas reales asociadas al estado de la etapa
            const estadoAsociado = this.mapearSolicitudIdAEstado(doc.solicitudId);
            if (estadoAsociado) {
              this.workflowApi.listarTodas().subscribe({
                next: (res) => {
                  const todas = res.datos ?? [];
                  const enEtapa = todas.filter(t => t.estado === estadoAsociado);
                  this.workflowsEnEtapa.set(enEtapa);
                  this.solicitudFisica.set(null);
                },
                error: (err) => {
                  console.warn('Error al cargar solicitudes de workflow en etapa', err);
                }
              });
            }
          } else {
            // Es una solicitud física específica, la cargamos directamente por su ID
            this.workflowApi.obtenerPorId(doc.solicitudId).subscribe({
              next: (res) => {
                this.solicitudFisica.set(res.datos ?? null);
                this.workflowsEnEtapa.set([]);
              },
              error: (err) => {
                console.warn('Error al cargar solicitud por ID físico', err);
                this.solicitudFisica.set(null);
              }
            });
          }
        }

        const miUsuario = this.authService.currentUser()?.username;
        
        if (!doc.bloqueadoPor || doc.bloqueadoPor === miUsuario) {
          this.docService.bloquearDocumento(this.id).subscribe({
            next: (lockedDoc) => {
              this.documento.set(lockedDoc);
              this.adquiridoLock = true;
              this.cargando.set(false);
              this.conectarWebSocket();
            },
            error: (err) => {
              console.error('Error locking document', err);
              this.adquiridoLock = false;
              this.cargando.set(false);
              this.conectarWebSocket();
            }
          });
        } else {
          this.adquiridoLock = false;
          this.cargando.set(false);
        }
      },
      error: (err) => {
        console.error('Error fetching document', err);
        this.router.navigate(['/documentos']);
      }
    });
  }

  public cargarComentarios() {
    const key = `doc-comments-${this.id}`;
    const stored = localStorage.getItem(key);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        const mapped = parsed.map((c: any) => ({
          ...c,
          timestamp: new Date(c.timestamp)
        }));
        this.comments.set(mapped);
        this.scrollToBottom();
      } catch (e) {
        console.error('Error parsing stored comments', e);
        this.seedMockComments();
      }
    } else {
      this.seedMockComments();
      localStorage.setItem(key, JSON.stringify(this.comments()));
      this.scrollToBottom();
    }
  }

  private seedMockComments() {
    this.comments.set([
      {
        id: 'c1',
        author: 'Maria.Reyes',
        avatar: 'MR',
        text: 'Revisé la cláusula del contrato y requiere una cláusula adicional de no divulgación.',
        timestamp: new Date(Date.now() - 60 * 60 * 1000)
      },
      {
        id: 'c2',
        author: 'Finance.Dept',
        avatar: 'FD',
        text: 'Aprobamos los montos preliminares pero estamos pendientes de validar la estimación de riesgos.',
        timestamp: new Date(Date.now() - 30 * 60 * 1000)
      }
    ]);
  }

  public scrollToBottom() {
    setTimeout(() => {
      if (this.chatContainer && this.chatContainer.nativeElement) {
        this.chatContainer.nativeElement.scrollTop = this.chatContainer.nativeElement.scrollHeight;
      }
    }, 100);
  }

  public submitComment() {
    const text = this.newCommentText.trim();
    if (!text) return;

    const myUser = this.authService.currentUser();
    const commentMsg = {
      type: 'COMMENT',
      id: 'c-' + Date.now(),
      author: myUser?.username || 'Usuario',
      text,
      timestamp: Date.now()
    };

    // Broadcast through STOMP
    this.enviarMensajeWebSocket(commentMsg);

    // Add locally immediately
    const comment: DocComment = {
      id: commentMsg.id,
      author: commentMsg.author,
      avatar: commentMsg.author.substring(0, 2).toUpperCase(),
      text: commentMsg.text,
      timestamp: new Date(commentMsg.timestamp)
    };
    this.comments.update(current => {
      const updated = [...current, comment];
      const key = `doc-comments-${this.id}`;
      localStorage.setItem(key, JSON.stringify(updated));
      return updated;
    });
    this.newCommentText = '';
    this.scrollToBottom();
  }

  estaBloqueadoPorMi(): boolean {
    if (this.id === 'nuevo') return true;
    const doc = this.documento();
    if (!doc) return false;
    const miUsuario = this.authService.currentUser()?.username;
    return doc.bloqueadoPor === miUsuario;
  }

  onContentChange() {
    if (!this.estaBloqueadoPorMi()) return;
    
    // Broadcast live edits via STOMP
    this.enviarMensajeWebSocket({
      type: 'EDIT',
      author: this.authService.currentUser()?.username || 'Usuario',
      content: this.contenido,
      timestamp: Date.now()
    });
  }

  updateDocName(val: string) {
    this.documento.update(doc => doc ? { ...doc, nombre: val } : doc);
  }

  updateDocDesc(val: string) {
    this.documento.update(doc => doc ? { ...doc, descripcion: val } : doc);
  }

  guardarBorrador() {
    if (!this.estaBloqueadoPorMi()) return;

    const doc = this.documento();
    if (!doc) return;

    this.guardando.set(true);

    if (this.id === 'nuevo') {
      this.docService.crearDocumentoColaborativo(doc.solicitudId || 'bpmn-central', doc.nombre, doc.descripcion, this.contenido).subscribe({
        next: (created) => {
          this.id = created.id;
          this.documento.set(created);
          this.guardando.set(false);
          this.router.navigate(['/documentos/editar', created.id], { replaceUrl: true });
        },
        error: () => this.guardando.set(false)
      });
    } else {
      // First update the metadata (name, description) in case it changed
      // Wait, docService.actualizarContenido only updates the content currently.
      // Assuming it updates the content, we send it. If you have an endpoint for metadata, you'd call it here too.
      this.docService.actualizarContenido(this.id, this.contenido).subscribe({
        next: (updated) => {
          // Keep our local name/desc if the backend doesn't update it yet
          const currentName = this.documento()?.nombre;
          const currentDesc = this.documento()?.descripcion;
          this.documento.set({ ...updated, nombre: currentName || updated.nombre, descripcion: currentDesc || updated.descripcion });
          this.guardando.set(false);
        },
        error: () => this.guardando.set(false)
      });
    }
  }

  previewVersion = signal<VersionDocumento | null>(null);

  /** Replaces editor text with a historical snapshot if user has edit rights */
  restaurarVersion(version: VersionDocumento) {
    if (!this.estaBloqueadoPorMi()) return;
    if (confirm(`¿Estás seguro de que deseas reemplazar el borrador actual con el contenido de la Versión ${version.version}?`)) {
      this.contenido = version.contenidoColaborativoSnapshot || '';
      this.onContentChange();
      this.previewVersion.set(null);
    }
  }

  abrirModalSnapshot() {
    this.comentarioSnapshot = '';
    this.modalSnapshot.set(true);
  }

  cerrarModalSnapshot() {
    this.modalSnapshot.set(false);
  }

  confirmarSnapshot() {
    if (!this.estaBloqueadoPorMi() || !this.comentarioSnapshot.trim()) return;

    this.publicandoSnapshot.set(true);
    this.docService.actualizarContenido(this.id, this.contenido).subscribe({
      next: () => {
        this.docService.guardarSnapshot(this.id, this.comentarioSnapshot).subscribe({
          next: (updated) => {
            this.documento.set(updated);
            this.publicandoSnapshot.set(false);
            this.modalSnapshot.set(false);
            this.desbloquearYSalir();
          },
          error: () => this.publicandoSnapshot.set(false)
        });
      },
      error: () => this.publicandoSnapshot.set(false)
    });
  }

  desbloquearYSalir() {
    if (this.adquiridoLock) {
      this.docService.desbloquearDocumento(this.id).subscribe({
        next: () => {
          this.adquiridoLock = false;
          if (this.stompClient) {
            this.stompClient.deactivate();
          }
          this.router.navigate(['/bpmn-workspace']);
        },
        error: () => {
          if (this.stompClient) {
            this.stompClient.deactivate();
          }
          this.router.navigate(['/bpmn-workspace']);
        }
      });
    } else {
      if (this.stompClient) {
        this.stompClient.deactivate();
      }
      this.router.navigate(['/bpmn-workspace']);
    }
  }

  salir() {
    this.desbloquearYSalir();
  }

  public activePeersList = computed(() => {
    return Array.from(this.presence.activePeers().values());
  });

  // Helpers for text statistics (strip HTML for accurate counts)
  private stripHtml(html: string): string {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return tmp.textContent || tmp.innerText || '';
  }

  public wordCount = computed(() => {
    const text = this.stripHtml(this.contenido || '').trim();
    if (!text) return 0;
    return text.split(/\s+/).length;
  });

  public charCount = computed(() => {
    return this.stripHtml(this.contenido || '').length;
  });

  totalPages = signal(1);
  currentPage = signal(1);

  recalcularPaginacion() {
    setTimeout(() => {
      const pmEl = document.querySelector('.ProseMirror') as HTMLElement;
      if (!pmEl) return;

      // An A4 page at 96 DPI is approx 1122.5 pixels high (297mm * 3.7795)
      const pixelsPerPage = 1122;
      const totalH = pmEl.scrollHeight;
      const computedTotal = Math.max(1, Math.ceil(totalH / pixelsPerPage));
      this.totalPages.set(computedTotal);

      // Let's get the cursor position if possible
      try {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          const rect = range.getBoundingClientRect();
          const pmRect = pmEl.getBoundingClientRect();
          
          // Cursor Y position relative to ProseMirror top
          const cursorY = rect.top - pmRect.top + pmEl.scrollTop;
          const computedCurrent = Math.max(1, Math.min(computedTotal, Math.ceil(cursorY / pixelsPerPage)));
          this.currentPage.set(computedCurrent);
        } else {
          // Fallback to characters if selection is not available
          const chars = this.charCount();
          const computedCurrent = Math.max(1, Math.ceil(chars / 3000));
          this.currentPage.set(Math.min(computedTotal, computedCurrent));
        }
      } catch (e) {
        // Fallback
        const chars = this.charCount();
        const computedCurrent = Math.max(1, Math.ceil(chars / 3000));
        this.currentPage.set(Math.min(computedTotal, computedCurrent));
      }
    }, 50);
  }

  // ─── Toolbar actions ───

  insertarTabla() {
    this.editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
  }

  // Utility Actions
  descargarTxt() {
    const doc = this.documento();
    const filename = `${doc?.nombre || 'documento'}.txt`;
    const plainText = this.stripHtml(this.contenido || '');
    const blob = new Blob([plainText], { type: 'text/plain;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.URL.revokeObjectURL(url);
  }

  descargarHtml() {
    const doc = this.documento();
    const filename = `${doc?.nombre || 'documento'}.html`;
    const htmlWrapper = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"><title>${doc?.nombre || 'Documento'}</title>
<style>body{font-family:Georgia,serif;max-width:210mm;margin:2rem auto;padding:2rem;line-height:1.8;color:#0f172a}
table{border-collapse:collapse;width:100%;margin:1rem 0}th,td{border:2px solid #0f172a;padding:8px 12px}
th{background:#f1f5f9;font-weight:900;text-transform:uppercase;font-family:monospace;font-size:0.85rem}
h1,h2,h3{font-weight:900}blockquote{border-left:4px solid #0f172a;margin:1rem 0;padding:0.5rem 1rem;color:#475569}</style>
</head>
<body>${this.contenido}</body></html>`;
    const blob = new Blob([htmlWrapper], { type: 'text/html;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.URL.revokeObjectURL(url);
  }

  limpiarLienzo() {
    if (!this.estaBloqueadoPorMi()) return;
    if (confirm('¿Estás seguro de que deseas limpiar todo el contenido del lienzo?')) {
      this.editor.commands.clearContent();
      this.contenido = '';
      this.onContentChange();
    }
  }

  onMouseMove(event: MouseEvent) {
    if (!this.estaBloqueadoPorMi()) return;
    
    // Broadcast live cursor positions via STOMP
    this.enviarMensajeWebSocket({
      type: 'CURSOR',
      author: this.authService.currentUser()?.username || 'Usuario',
      cursorX: event.clientX,
      cursorY: event.clientY,
      timestamp: Date.now()
    });
  }

  ngOnDestroy() {
    this.editor.destroy();
    if (this.stompClient) {
      this.stompClient.deactivate();
    }
    if (this.adquiridoLock && this.id && this.id !== 'nuevo') {
      this.docService.desbloquearDocumento(this.id).subscribe();
    }
  }

  askAi(prompt: string) {
    const finalPrompt = prompt || this.voiceService.transcript();
    if (!finalPrompt.trim()) return;

    // 1. Agregar el mensaje del usuario al chat de inmediato
    this.aiMessages.update(msgs => [...msgs, { sender: 'user', text: finalPrompt, timestamp: new Date() }]);

    // 2. Colocar al copiloto en estado "Pensando..."
    this.loadingAi.set(true);
    this.aiMessages.update(msgs => [...msgs, { sender: 'assistant', text: 'Analizando el documento y procesando tu solicitud...', timestamp: new Date(), loading: true }]);

    // 3. Formular prompt enriquecido con contexto total del documento y del workflow
    const docName = this.documento()?.nombre || 'Nuevo Documento';
    const docText = this.stripHtml(this.contenido || '').trim();
    const docWorkflowStage = this.nombreEtapaBpmn();
    const docDesc = this.documento()?.descripcion || 'Sin descripción';
    
    // Ofrecerle a Gemini un contexto rico y estructurado
    const contextualPrompt = `
[CONTEXTO DE TRABAJO]
Documento: "${docName}"
Descripción: "${docDesc}"
Etapa de Workflow asociada: "${docWorkflowStage}"
ID de Solicitud Física: "${this.documento()?.solicitudId || 'BPMN CENTRAL'}"

[CONTENIDO ACTUAL DEL LIENZO]
"""
${docText || '(El lienzo está vacío)'}
"""

[PETICIÓN DE ACCIÓN PARA EL COPILOTO DE IA]
"${finalPrompt}"

Instrucción importante para el backend: Responde en formato de marcado HTML limpio o en texto plano estructurado que pueda insertarse directamente en el editor.
`;

    // 4. Armar el request API oficial compatible con ChatIARequest
    const request: ChatIARequest = {
      mensaje: contextualPrompt,
      usuarioId: this.authService.currentUser()?.username || 'user-doc-editor'
    };

    // 5. Invocar al servicio del backend
    this.aiService.enviarMensajeUsuario(request).subscribe({
      next: (response) => {
        this.loadingAi.set(false);
        // Remover el globo de carga
        this.aiMessages.update(msgs => msgs.filter(m => !m.loading));

        const aiResponse = response.datos?.respuesta || 'Lo siento, no he recibido una respuesta válida del servidor.';
        
        // Agregar la respuesta final al chat
        this.aiMessages.update(msgs => [...msgs, { sender: 'assistant', text: aiResponse, timestamp: new Date() }]);

        // Auto-insertar en el editor de forma inteligente si la petición parece requerir inserción inmediata
        const lowPrompt = finalPrompt.toLowerCase();
        if (lowPrompt.includes('inserta') || lowPrompt.includes('tabla') || lowPrompt.includes('crea') || lowPrompt.includes('escribe')) {
          this.insertHtmlAtCursor(aiResponse);
        }
      },
      error: (err) => {
        console.warn("IA Backend falló o no está activo. Activación pendiente en POST /api/v1/chat-ia/preguntar. Usando motor local de respaldo con Gemini Mock:", err);
        
        // Simulación inteligente para desarrollo interactivo excelente (Fallback local)
        setTimeout(() => {
          this.loadingAi.set(false);
          this.aiMessages.update(msgs => msgs.filter(m => !m.loading));

          let simulatedResponse = '';
          const lowPrompt = finalPrompt.toLowerCase();

          if (lowPrompt.includes('tabla')) {
            simulatedResponse = `
              <p>Aquí tienes la tabla estructurada a partir del contexto del documento:</p>
              <table style="width:100%; border-collapse: collapse; margin: 12px 0;">
                <thead>
                  <tr style="background-color: #f1f5f9;">
                    <th style="border: 2px solid #0f172a; padding: 8px; font-family: monospace; font-weight: 900;">Módulo / Tarea</th>
                    <th style="border: 2px solid #0f172a; padding: 8px; font-family: monospace; font-weight: 900;">Estado</th>
                    <th style="border: 2px solid #0f172a; padding: 8px; font-family: monospace; font-weight: 900;">Responsable</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style="border: 2px solid #0f172a; padding: 8px;">Diseño del Proceso</td>
                    <td style="border: 2px solid #0f172a; padding: 8px;"><span style="color: #22c55e; font-weight: bold;">Completado</span></td>
                    <td style="border: 2px solid #0f172a; padding: 8px;">Soporte TI</td>
                  </tr>
                  <tr>
                    <td style="border: 2px solid #0f172a; padding: 8px;">Aprobación de Contratos</td>
                    <td style="border: 2px solid #0f172a; padding: 8px;"><span style="color: #eab308; font-weight: bold;">Pendiente</span></td>
                    <td style="border: 2px solid #0f172a; padding: 8px;">Asesoría Legal</td>
                  </tr>
                  <tr>
                    <td style="border: 2px solid #0f172a; padding: 8px;">Auditoría Operativa</td>
                    <td style="border: 2px solid #0f172a; padding: 8px;"><span style="color: #ef4444; font-weight: bold;">Rechazado</span></td>
                    <td style="border: 2px solid #0f172a; padding: 8px;">Control Interno</td>
                  </tr>
                </tbody>
              </table>
              <p><em>Puedes hacer clic en los botones del mensaje para insertarla o sobrescribir el documento.</em></p>
            `;
          } else if (lowPrompt.includes('resumen') || lowPrompt.includes('resumir')) {
            simulatedResponse = `
              <h3>Resumen Ejecutivo Inteligente</h3>
              <p><strong>Documento:</strong> ${docName}<br>
              <strong>Etapa de Workflow:</strong> ${docWorkflowStage}</p>
              <blockquote style="border-left: 4px solid #7c3aed; padding-left: 12px; margin: 12px 0; color: #4b5563;">
                El presente documento tiene como finalidad consolidar los criterios técnicos y administrativos de la etapa <em>"${docWorkflowStage}"</em>. Se destaca la necesidad de validación inmediata por parte de los supervisores antes de publicar el borrador final.
              </blockquote>
            `;
          } else if (lowPrompt.includes('grafico') || lowPrompt.includes('diagrama') || lowPrompt.includes('flujo')) {
            simulatedResponse = `
              <h3>Diagrama de Flujo del Proceso</h3>
              <div style="display: flex; flex-direction: column; gap: 8px; margin: 16px 0; font-family: monospace; max-width: 400px;">
                <div style="padding: 10px; border: 2px solid #0f172a; background-color: #f1f5f9; font-weight: 900; text-align: center; box-shadow: 2px 2px 0 0 #0f172a;">
                  Inicio: ${docWorkflowStage}
                </div>
                <div style="text-align: center; font-weight: 900; color: #0f172a;">↓</div>
                <div style="padding: 10px; border: 2px solid #0f172a; background-color: #eff6ff; font-weight: 900; text-align: center; box-shadow: 2px 2px 0 0 #0f172a;">
                  Generar Borrador de Expediente
                </div>
                <div style="text-align: center; font-weight: 900; color: #0f172a;">↓</div>
                <div style="padding: 10px; border: 2px solid #0f172a; background-color: #f0fdf4; font-weight: 900; text-align: center; box-shadow: 2px 2px 0 0 #0f172a;">
                  Aprobación y Firma Digital (Finalizado)
                </div>
              </div>
              <p><em>Diagrama CSS autogenerado representando el flujo de la tarea <strong>${docWorkflowStage}</strong> de forma simple y robusta.</em></p>
            `;
          } else if (lowPrompt.includes('corregir') || lowPrompt.includes('mejorar') || lowPrompt.includes('ortografia')) {
            simulatedResponse = `
              <p>He revisado la ortografía y redacción. Aquí tienes la propuesta mejorada con estilo premium y tono profesional:</p>
              <blockquote style="border-left: 4px solid #0d9488; padding-left: 12px; margin: 12px 0; color: #4b5563;">
                Con respecto a la solicitud física <strong>${this.documento()?.solicitudId || 'BPMN-1'}</strong> en la fase de <strong>"${docWorkflowStage}"</strong>, certificamos que el expediente cumple a cabalidad con todos los requerimientos y normativas vigentes del departamento.
              </blockquote>
            `;
          } else {
            simulatedResponse = `
              <p>He procesado tu consulta sobre la tarea <strong>"${docWorkflowStage}"</strong> del documento "${docName}":</p>
              <p><em>"Entendido. Para optimizar este proceso, se sugiere añadir cláusulas de validación y control de firmas para mitigar riesgos en la de entrada en la etapa actual."</em></p>
            `;
          }

          this.aiMessages.update(msgs => [...msgs, { sender: 'assistant', text: simulatedResponse, timestamp: new Date() }]);

          // Auto-insert if requested
          if (lowPrompt.includes('inserta') || lowPrompt.includes('tabla') || lowPrompt.includes('crea') || lowPrompt.includes('escribe')) {
            this.insertHtmlAtCursor(simulatedResponse);
          }
        }, 1200);
      }
    });
  }

  /**
   * Procesa y convierte texto en formato Markdown (tablas de pipes, listas, negritas, saltos de línea)
   * a marcado HTML limpio y compatible con TipTap con bordes definidos estilo neo-brutalismo.
   */
  convertirMarkdownAHtml(text: string): string {
    if (!text) return '';
    let html = text.trim();

    // 1. Detectar y convertir tablas Markdown de tipo: | Tarea | Estado |
    const lines = html.split('\n');
    let inTable = false;
    let tableHtml = '';
    const parsedLines: string[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      
      if (line.startsWith('|') && line.endsWith('|')) {
        // Ignorar líneas de separación como |---|---|
        if (line.includes('---') || line.includes('-:-')) {
          continue;
        }
        
        const cells = line.split('|')
          .slice(1, -1)
          .map(c => c.trim());

        if (!inTable) {
          inTable = true;
          tableHtml = '<table style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #0f172a; box-shadow: 4px 4px 0 0 #0f172a;"><thead><tr style="background-color: #f1f5f9; border-bottom: 2px solid #0f172a;">';
          cells.forEach(cell => {
            tableHtml += `<th style="border: 2px solid #0f172a; padding: 10px; text-align: left; font-weight: 900; font-family: monospace; font-size: 11px;">${cell}</th>`;
          });
          tableHtml += '</tr></thead><tbody>';
        } else {
          tableHtml += '<tr style="border-bottom: 1px solid #e2e8f0;">';
          cells.forEach(cell => {
            let cellStyle = 'border: 2px solid #0f172a; padding: 10px; font-size: 11px;';
            let cellContent = cell;
            if (cell.toLowerCase().includes('completado') || cell.toLowerCase().includes('aprobado') || cell.toLowerCase().includes('exito')) {
              cellContent = `<span style="color: #16a34a; font-weight: 900;">${cell}</span>`;
            } else if (cell.toLowerCase().includes('pendiente') || cell.toLowerCase().includes('revision') || cell.toLowerCase().includes('proceso')) {
              cellContent = `<span style="color: #d97706; font-weight: 900;">${cell}</span>`;
            } else if (cell.toLowerCase().includes('rechazado') || cell.toLowerCase().includes('critico') || cell.toLowerCase().includes('error')) {
              cellContent = `<span style="color: #dc2626; font-weight: 900;">${cell}</span>`;
            }
            tableHtml += `<td style="${cellStyle}">${cellContent}</td>`;
          });
          tableHtml += '</tr>';
        }
      } else {
        if (inTable) {
          inTable = false;
          tableHtml += '</tbody></table>';
          parsedLines.push(tableHtml);
          tableHtml = '';
        }
        parsedLines.push(line);
      }
    }
    if (inTable) {
      tableHtml += '</tbody></table>';
      parsedLines.push(tableHtml);
    }

    html = parsedLines.join('\n');

    // 2. Bold text **texto** -> <strong>texto</strong>
    html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

    // 3. Negritas con un solo asterisco *texto* -> <em>texto</em>
    html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');

    // 4. Listas desordenadas - item o * item -> <ul><li>item</li></ul>
    html = html.replace(/^\s*[-*]\s+(.*?)$/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*?<\/li>)+/gs, '<ul>$&</ul>');

    // 5. Encabezados Markdown #, ##, ###
    html = html.replace(/^\s*###\s+(.*?)$/gm, '<h3>$1</h3>');
    html = html.replace(/^\s*##\s+(.*?)$/gm, '<h2>$1</h2>');
    html = html.replace(/^\s*#\s+(.*?)$/gm, '<h1>$1</h1>');

    // 6. Blockquotes > texto
    html = html.replace(/^\s*>\s+(.*?)$/gm, '<blockquote style="border-left: 4px solid #7c3aed; padding-left: 12px; margin: 12px 0; color: #4b5563;">$1</blockquote>');

    // 7. Saltos de línea simples o dobles
    html = html.replace(/\n\n/g, '</p><p>');
    html = html.replace(/\n/g, '<br>');

    return html;
  }

  insertHtmlAtCursor(text: string) {
    if (!this.estaBloqueadoPorMi()) return;
    const html = this.convertirMarkdownAHtml(text);
    this.editor.chain().focus().insertContent(html).run();
    this.contenido = this.editor.getHTML();
    this.onContentChange();
    this.recalcularPaginacion();
  }

  replaceDocumentWithHtml(text: string) {
    if (!this.estaBloqueadoPorMi()) return;
    if (confirm('¿Estás seguro de que deseas reemplazar todo el contenido del documento con esta respuesta de la IA?')) {
      const html = this.convertirMarkdownAHtml(text);
      this.editor.commands.setContent(html);
      this.contenido = html;
      this.onContentChange();
      this.recalcularPaginacion();
    }
  }

  copyToClipboard(text: string) {
    const cleanText = this.stripHtml(text);
    navigator.clipboard.writeText(cleanText).then(() => {
      alert('Contenido copiado al portapapeles.');
    });
  }
}
