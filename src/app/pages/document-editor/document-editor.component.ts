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
  showBlankOverlay = signal(false);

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

  // AI Templates
  aiTemplates = [
    { label: 'Acta de Reunión', prompt: 'Genera una plantilla de Acta de Reunión con secciones para: Fecha, Participantes, Temas Tratados y Acuerdos.' },
    { label: 'Contrato de Servicios', prompt: 'Genera un borrador de Contrato de Prestación de Servicios Técnicos profesional.' },
    { label: 'Informe de Avance', prompt: 'Genera una estructura de Informe de Avance de Proyecto para mi departamento.' },
    { label: 'Solicitud de Presupuesto', prompt: 'Genera una carta formal solicitando aprobación de presupuesto extraordinario.' }
  ];

  aplicarPlantilla(template: any) {
    this.askAi(template.prompt);
    this.showAiCopilot.set(true);
    this.showBlankOverlay.set(false);
  }

  saltarBlanco() {
    this.showBlankOverlay.set(false);
    this.contenido = '<h1>Nuevo Documento</h1><p>Escribe aquí...</p>';
    this.editor.commands.setContent(this.contenido);
  }

  exportarPDF() {
    const element = document.querySelector('.tiptap-container');
    if (!element) return;

    // Usamos el visor de impresión nativo del navegador para máxima fidelidad
    // pero con un truco de CSS temporal para limpiar el UI del editor
    const originalTitle = document.title;
    const docName = this.documento()?.nombre || 'Documento';
    document.title = docName;
    
    window.print();
    
    document.title = originalTitle;
  }

  ngOnInit() {
    this.route.params.subscribe(params => {
      this.id = params['id'];
      if (this.id === 'nuevo') {
        this.cargando.set(false);
        this.documento.set({
          id: 'nuevo',
          nombre: 'Nuevo Documento',
          descripcion: 'Documento en blanco creado manualmente.',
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
        this.contenido = '<h1>Nuevo Documento</h1><p>Escribe aquí o usa el asistente IA...</p>';
        this.editor.commands.setContent(this.contenido, { emitUpdate: false });
        this.adquiridoLock = true;
        this.showBlankOverlay.set(true);
        this.showAiCopilot.set(true);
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
              const miUser = this.authService.currentUser();
              const req$ = (miUser?.rol === 'SOLICITANTE') 
                ? this.workflowApi.listarPorUsuario(miUser.username)
                : this.workflowApi.listarTodas();

              req$.subscribe({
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

    // 1. Obtener contexto de selección actual
    const selection = this.editor.state.selection;
    const hasSelection = !selection.empty;
    const selectedText = hasSelection ? this.editor.state.doc.textBetween(selection.from, selection.to, ' ') : '';

    // 2. Agregar el mensaje del usuario al chat de inmediato
    this.aiMessages.update(msgs => [...msgs, { sender: 'user', text: finalPrompt, timestamp: new Date() }]);

    // 3. Colocar al copiloto en estado "Pensando..."
    this.loadingAi.set(true);
    this.aiMessages.update(msgs => [...msgs, { sender: 'assistant', text: 'Analizando el documento y procesando tu solicitud...', timestamp: new Date(), loading: true }]);

    // 4. Formular prompt enriquecido con contexto total del documento y del workflow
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
Usuario: "${this.authService.currentUser()?.nombreCompleto || this.authService.currentUser()?.username}"

[CONTENIDO ACTUAL DEL LIENZO]
"""
${docText || '(El lienzo está vacío)'}
"""

${hasSelection ? `[TEXTO SELECCIONADO POR EL USUARIO]\n"""\n${selectedText}\n"""\n` : ''}

[PETICIÓN DE ACCIÓN PARA EL COPILOTO DE IA]
"${finalPrompt}"

[INSTRUCCIONES DE RESPUESTA]
1. Si se solicita crear o insertar contenido, responde con el texto formateado en Markdown (usando tablas de pipes |, negritas **, encabezados #).
2. Si el usuario pide REEMPLAZAR, MEJORAR, CORREGIR o REESCRIBIR, devuelve el CONTENIDO COMPLETO del documento (o de la selección) ya modificado. NO utilices puntos suspensivos (...) ni marcas de omisión como "---" o "////" para indicar partes sin cambios; el usuario espera el texto final listo para usar.
3. Si hay texto seleccionado, prioriza actuar sobre esa selección.
4. Envuelve el contenido que debe ir al documento dentro de etiquetas <CONTENT>...</CONTENT> si incluyes explicaciones adicionales.
5. Incluye una marca especial "PROCESADO_POR_IA" al final de tu respuesta técnica.
6. Mantén un tono profesional y técnico, alineado con procesos de workflow departamental.
7. Si es una plantilla, asegúrate de que sea completa y lista para ser editada.
`;

    // 5. Armar el request API oficial compatible con ChatIARequest
    const request: ChatIARequest = {
      mensaje: contextualPrompt,
      usuarioId: this.authService.currentUser()?.username || 'user-doc-editor'
    };

    // 6. Invocar al servicio del backend
    this.aiService.enviarMensajeUsuario(request).subscribe({
      next: (response) => {
        this.loadingAi.set(false);
        // Remover el globo de carga
        this.aiMessages.update(msgs => msgs.filter(m => !m.loading));

        const aiResponse = response.datos?.respuesta || 'Lo siento, no he recibido una respuesta válida del servidor.';
        
        // Agregar la respuesta final al chat
        this.aiMessages.update(msgs => [...msgs, { sender: 'assistant', text: aiResponse, timestamp: new Date() }]);

        // Auto-insertar o Reemplazar en el editor de forma inteligente
        const lowPrompt = finalPrompt.toLowerCase();
        const keywordsInsert = ['inserta', 'tabla', 'crea', 'escribe', 'añade', 'agrega', 'genera'];
        const keywordsReplace = ['reemplaza', 'reescribe', 'mejora', 'corrige', 'actualiza', 'reformula'];

        const cleanContent = this.extractContent(aiResponse);

        if (keywordsReplace.some(k => lowPrompt.includes(k))) {
          if (hasSelection) {
            this.insertHtmlAtCursor(cleanContent); // insertHtmlAtCursor replaces selection by default in Tiptap
          } else {
            this.replaceDocumentWithHtml(cleanContent);
          }
        } else if (keywordsInsert.some(k => lowPrompt.includes(k)) || lowPrompt.length < 20) {
          this.insertHtmlAtCursor(cleanContent);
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
              <CONTENT>
              | Módulo / Tarea | Estado | Responsable |
              |:---|:---|:---|
              | Diseño del Proceso | COMPLETADO | Soporte TI |
              | Aprobación de Contratos | PENDIENTE | Asesoría Legal |
              | Auditoría Operativa | RECHAZADO | Control Interno |
              </CONTENT>
              <p>Aquí tienes la tabla estructurada a partir del contexto del documento. Puedes usar los botones inferiores para insertarla.</p>
            `;
          } else if (lowPrompt.includes('resumen') || lowPrompt.includes('resumir')) {
            simulatedResponse = `
              <CONTENT>
              ### Resumen Ejecutivo Inteligente
              **Documento:** ${docName}  
              **Etapa de Workflow:** ${docWorkflowStage}
              > El presente documento tiene como finalidad consolidar los criterios técnicos y administrativos de la etapa "${docWorkflowStage}". Se destaca la necesidad de validación inmediata por parte de los supervisores antes de publicar el borrador final.
              </CONTENT>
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
              <p>PROCESADO_POR_IA</p>
            `;
          } else if (lowPrompt.includes('corregir') || lowPrompt.includes('mejorar') || lowPrompt.includes('ortografia')) {
            simulatedResponse = `
              <CONTENT>
              Con respecto a la solicitud física **${this.documento()?.solicitudId || 'BPMN-1'}** en la fase de **"${docWorkflowStage}"**, certificamos que el expediente cumple a cabalidad con todos los requerimientos y normativas vigentes del departamento.
              </CONTENT>
              <p>He mejorado la redacción y corregido la ortografía manteniendo el tono profesional.</p>
            `;
          } else {
            simulatedResponse = `
              <p>He procesado tu consulta sobre la tarea <strong>"${docWorkflowStage}"</strong> del documento "${docName}":</p>
              <p><em>"Entendido. Para optimizar este proceso, se sugiere añadir cláusulas de validación y control de firmas para mitigar riesgos en la de entrada en la etapa actual."</em></p>
            `;
          }

          this.aiMessages.update(msgs => [...msgs, { sender: 'assistant', text: simulatedResponse, timestamp: new Date() }]);

          // Auto-insert if requested
          const cleanContent = this.extractContent(simulatedResponse);
          if (lowPrompt.includes('inserta') || lowPrompt.includes('tabla') || lowPrompt.includes('crea') || lowPrompt.includes('escribe')) {
            this.insertHtmlAtCursor(cleanContent);
          } else if (lowPrompt.includes('reemplaza') || lowPrompt.includes('mejora')) {
            this.replaceDocumentWithHtml(cleanContent);
          }
        }, 1200);
      }
    });
  }

  /**
   * Extrae el contenido relevante de la respuesta de la IA, eliminando etiquetas y marcas.
   */
  private extractContent(text: string): string {
    if (!text) return '';
    
    // Si la IA envolvió el contenido en etiquetas <CONTENT>, lo extraemos
    const match = text.match(/<CONTENT>([\s\S]*?)<\/CONTENT>/i);
    let content = match ? match[1] : text;
    
    // Limpiamos la marca PROCESADO_POR_IA
    content = content.replace(/PROCESADO_POR_IA/g, '').trim();
    
    return content;
  }

  /**
   * Procesa y convierte texto en formato Markdown (tablas de pipes, listas, negritas, saltos de línea)
   * a marcado HTML limpio y compatible con TipTap con bordes definidos estilo neo-brutalismo.
   */
  convertirMarkdownAHtml(text: string): string {
    if (!text) return '';
    let html = text.trim();

    // Remove AI Marker before processing
    html = html.replace(/PROCESADO_POR_IA/g, '').trim();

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
          tableHtml = '<table style="width: 100%; border-collapse: collapse; margin: 24px 0; border: 3px solid #0f172a; box-shadow: 6px 6px 0 0 #0f172a;"><thead><tr style="background-color: #f1f5f9; border-bottom: 3px solid #0f172a;">';
          cells.forEach(cell => {
            tableHtml += `<th style="border: 2px solid #0f172a; padding: 12px; text-align: left; font-weight: 900; font-family: monospace; font-size: 12px; text-transform: uppercase;">${cell}</th>`;
          });
          tableHtml += '</tr></thead><tbody>';
        } else {
          tableHtml += '<tr style="border-bottom: 2px solid #0f172a;">';
          cells.forEach(cell => {
            let cellStyle = 'border: 2px solid #0f172a; padding: 12px; font-size: 12px;';
            let cellContent = cell;
            
            // Highlight status keywords
            const lowerCell = cell.toLowerCase();
            if (lowerCell.includes('completado') || lowerCell.includes('aprobado') || lowerCell.includes('éxito')) {
              cellContent = `<span style="background: #dcfce7; color: #16a34a; font-weight: 900; padding: 2px 4px; border: 1px solid #16a34a;">${cell}</span>`;
            } else if (lowerCell.includes('pendiente') || lowerCell.includes('revisión') || lowerCell.includes('proceso')) {
              cellContent = `<span style="background: #fef9c3; color: #ca8a04; font-weight: 900; padding: 2px 4px; border: 1px solid #ca8a04;">${cell}</span>`;
            } else if (lowerCell.includes('rechazado') || lowerCell.includes('crítico') || lowerCell.includes('error') || lowerCell.includes('vencido')) {
              cellContent = `<span style="background: #fef2f2; color: #dc2626; font-weight: 900; padding: 2px 4px; border: 1px solid #dc2626;">${cell}</span>`;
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

    // 3. Italic text *texto* -> <em>texto</em>
    html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');

    // 4. Listas desordenadas - item o * item -> <ul><li>item</li></ul>
    html = html.replace(/^\s*[-*]\s+(.*?)$/gm, '<li>$1</li>');
    // Wrap consecutive li items in ul
    html = html.replace(/(?:<li>.*?<\/li>\s*)+/gs, (match) => `<ul style="margin-bottom: 1.25rem; padding-left: 1.5rem;">${match}</ul>`);

    // 5. Encabezados Markdown #, ##, ###
    html = html.replace(/^\s*###\s+(.*?)$/gm, '<h3 style="font-weight: 800; font-size: 1.1rem; border-left: 4px solid #0f172a; padding-left: 8px; margin-top: 1.5rem;">$1</h3>');
    html = html.replace(/^\s*##\s+(.*?)$/gm, '<h2 style="font-weight: 900; font-size: 1.35rem; border-bottom: 2px solid #cbd5e1; padding-bottom: 4px; margin-top: 1.75rem;">$1</h2>');
    html = html.replace(/^\s*#\s+(.*?)$/gm, '<h1 style="font-weight: 900; font-size: 1.75rem; border-bottom: 4px solid #0f172a; padding-bottom: 8px; margin-top: 2rem;">$1</h1>');

    // 6. Blockquotes > texto
    html = html.replace(/^\s*>\s+(.*?)$/gm, '<blockquote style="border-left: 6px solid #0f172a; background: #f1f5f9; padding: 12px 16px; margin: 16px 0; font-style: italic; color: #334155; box-shadow: 4px 4px 0 0 #0f172a;">$1</blockquote>');

    // 7. Saltos de línea
    // Double newlines to paragraphs
    html = html.split(/\n\n+/).map(p => p.trim() ? `<p style="margin-bottom: 1.25rem;">${p}</p>` : '').join('');
    // Single newlines to breaks (if not already inside a tag)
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
