import { Component, inject, OnInit, signal, computed, OnDestroy } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { WorkflowDepartamentalService } from '../../api/api/workflowDepartamental.service';
import { SolicitudResponse } from '../../api/model/solicitudResponse';
import { CambiarEstadoRequest } from '../../api/model/cambiarEstadoRequest';
import { AsignarUsuarioRequest } from '../../api/model/asignarUsuarioRequest';
import { ReasignarDepartamentoRequest } from '../../api/model/reasignarDepartamentoRequest';
import { DatePipe, NgClass, UpperCasePipe, DecimalPipe } from '@angular/common';
import { AuthService } from '../../auth/auth.service';
import { MatIconModule } from '@angular/material/icon';
import {
  ReasignacionRecomendacion,
  WorkflowSupportService,
  PresenciaUsuario
} from '../../workflow/workflow-support.service';
import { AdminUser, AdminUsersService } from '../../admin/admin-users.service';
import { FormFieldDefinition, DrillDownTab } from '../bpmn-workspace/bpmn-workspace.models';
import { VoiceRecognitionService } from '../../shared/services/voice-recognition.service';
import { AsistenteIAService } from '../../api/api/asistenteIA.service';
import { PrediccionIA } from '../../workflow/workflow-support.service';

interface ResumenReasignacion {
  desde: string;
  hacia: string;
  comentario?: string;
}

interface EventoHistorialView {
  estadoAnterior?: string;
  estadoNuevo?: string;
  comentario?: string;
}

@Component({
  selector: 'app-detalle-solicitud',
  standalone: true,
  imports: [RouterLink, DatePipe, NgClass, DecimalPipe, ReactiveFormsModule, MatIconModule],
  templateUrl: './detalle-solicitud.component.html',
  styleUrl: './detalle-solicitud.component.css'
})
export class DetalleSolicitudComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private workflowService = inject(WorkflowDepartamentalService);
  private workflowSupportService = inject(WorkflowSupportService);
  private adminUsersService = inject(AdminUsersService);
  private fb = inject(FormBuilder);
  authService = inject(AuthService);
  public voiceService = inject(VoiceRecognitionService);
  private aiService = inject(AsistenteIAService);

  solicitud = signal<any | null>(null);
  cargando = signal(true);
  errorCarga = signal<string | null>(null);
  isAiFilling = signal(false);
  
  // Predictive Engine State
  prediccionIA = signal<PrediccionIA | null>(null);
  loadingPredictivo = signal(false);

  /** Collaborative Presence: Global Signal */
  presenciaResumen = this.workflowSupportService.presenciaResumen;
  private autoSyncTimer: ReturnType<typeof setInterval> | null = null;
  
  colaboradorActivo = computed(() => {
    const s = this.solicitud();
    const online = this.presenciaResumen()?.usuariosOnline || [];
    
    if (!s) return null;
    
    // Verifica si el Revisor Asignado está en línea (asegurándose que no sea el mismo usuario navegando)
    if (s.usuarioAsignado && s.usuarioAsignado !== this.authService.currentUser()?.username) {
      const isOnline = online.find((u: PresenciaUsuario) => u.username === s.usuarioAsignado || u.nombreCompleto === s.usuarioAsignado);
      if (isOnline) return { name: isOnline.nombreCompleto || isOnline.username, role: isOnline.rol, action: 'evaluando operativas' };
    }
    
    // Check if the creator is online
    if (s.usuarioCreador && s.usuarioCreador !== this.authService.currentUser()?.username) {
      const isOnline = online.find((u: PresenciaUsuario) => u.username === s.usuarioCreador || u.nombreCompleto === s.usuarioCreador);
      if (isOnline) return { name: isOnline.nombreCompleto || isOnline.username, role: 'CREADOR', action: 'supervisando flujos' };
    }
    
    return null;
  });

  private readonly fallbackDepartamentos = ['Sistemas', 'Ventas', 'Recursos Humanos'];

  departamentosCatalogo = signal<string[]>(this.fallbackDepartamentos);
  recomendacion = signal<ReasignacionRecomendacion | null>(null);
  cargandoRecomendacion = signal(false);
  usuariosAsignables = signal<AdminUser[]>([]);
  errorAsignacion = signal<string | null>(null);
  errorReasignacion = signal<string | null>(null);
  modalConfirmacionReasignacion = signal(false);
  resumenReasignacion = signal<ResumenReasignacion | null>(null);
  
  workflowDefinitions = signal<any[]>([]);
  selectedWorkflowKey = signal<string>('');
  
  // Dynamic Forms State
  formFields = signal<FormFieldDefinition[]>([]);
  formValues = signal<Record<string, any>>({});
  
  form = this.fb.group({
    comentario: ['', [Validators.required, Validators.maxLength(250)]]
  });

  asignarForm = this.fb.group({
    usuarioAsignado: ['', Validators.required]
  });

  reasignarForm = this.fb.group({
    nuevoDepartamento: ['Sistemas', Validators.required],
    comentario: ['']
  });

  isSubmitting = false;
  showAiInsights = signal(false);

  toggleAiCopilot() {
    this.showAiInsights.update(v => !v);
  }

  ngOnInit() {
    this.cargarCatalogoDepartamentos();
    this.cargarUsuariosAsignables();
    this.cargarDefinicionesBpm();
    this.iniciarAutoSync();

    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.cargarDependencias(id);
        this.cargarRecomendacion(id);
      }
    });
  }

  ngOnDestroy() {
    this.detenerAutoSync();
  }

  private iniciarAutoSync() {
    if (this.autoSyncTimer) return;

    this.autoSyncTimer = setInterval(() => {
      this.syncSilencioso();
    }, 15000);
  }

  private detenerAutoSync() {
    if (!this.autoSyncTimer) return;
    clearInterval(this.autoSyncTimer);
    this.autoSyncTimer = null;
  }

  private syncSilencioso() {
    const id = this.solicitud()?.id;
    if (!id) return;
    
    this.workflowService.obtenerPorId(id).subscribe({
      next: (res) => {
        if (res.datos) {
          const current = this.solicitud();
          const incoming = res.datos as SolicitudResponse;
          // Sólo actualiza la señal si hubo cambios de estado o historial para evitar reflows pesados innecesarios
          if (current && (current.estado !== incoming.estado || current.historial?.length !== incoming.historial?.length || current.departamentoActual !== incoming.departamentoActual || current.usuarioAsignado !== incoming.usuarioAsignado)) {
            this.solicitud.set(incoming);
            this.formValues.set(incoming.datosFormulario || {});
          }
        }
      }
    });
  }

  private cargarConfiguracionFormulario(workflowKey: string, tareaId: string) {
    this.workflowSupportService.obtenerWorkflowDefinition(workflowKey).subscribe({
      next: (def: any) => {
        if (def && def.xml) {
          this.extraerCamposDeXml(def.xml, tareaId);
        }
      }
    });
  }

  private async extraerCamposDeXml(xml: string, tareaId: string) {
    if (!xml || !tareaId) {
      this.formFields.set([]);
      return;
    }

    try {
      // 1. Intentar Parser Oficial (Moddle)
      const [{ default: BpmnModdle }] = await Promise.all([
        import('bpmn-moddle')
      ]);
      
      // Registrar todas las posibles variantes de URI usadas en el proyecto
      const moddle = new BpmnModdle({
        wf: 'http://workflow.com/schema',
        wf2: 'http://workflow.com/schema/bpmn'
      });
      
      const { rootElement } = await moddle.fromXML(xml);
      
      const buscarEnNodo = (node: any): any => {
        if (!node) return null;
        if (node.id === tareaId) return node;
        
        // Buscar en flowElements (Tareas, Gateways, etc)
        if (node.flowElements) {
          for (const child of node.flowElements) {
            const found = buscarEnNodo(child);
            if (found) return found;
          }
        }
        
        // Buscar en rootElements (Procesos, Colaboraciones)
        if (node.rootElements) {
          for (const child of node.rootElements) {
            const found = buscarEnNodo(child);
            if (found) return found;
          }
        }

        // Buscar en Lanes
        if (node.laneSets) {
          for (const ls of node.laneSets) {
            if (ls.lanes) {
              for (const l of ls.lanes) {
                const found = buscarEnNodo(l);
                if (found) return found;
              }
            }
          }
        }
        
        if (node.processRef) return buscarEnNodo(node.processRef);
        return null;
      };

      const task = buscarEnNodo(rootElement);
      
      if (task) {
        // Intentar obtener el atributo de varias formas posibles
        const formAttr = task.$attrs?.['wf:form'] || 
                         task.$attrs?.['wf2:form'] || 
                         task['wf:form'] || 
                         task['form'] ||
                         task.get?.('wf:form') ||
                         task.get?.('form');
                         
        if (formAttr) {
          try {
            const cleanJson = String(formAttr).replace(/&quot;/g, '"').replace(/&apos;/g, "'");
            const parsed = JSON.parse(cleanJson);
            if (Array.isArray(parsed)) {
              this.formFields.set(parsed);
              return;
            }
          } catch (e) { 
            console.warn('Moddle JSON parse failed, trying regex fallback...', e); 
          }
        }
      }

      // 2. Fallback: Regex de alto espectro (No depende de namespaces ni de la estructura del objeto)
      // Busca el ID de la tarea y luego intenta capturar el contenido de cualquier atributo que termine en ':form'
      const taskSectionRegex = new RegExp(`<[^>]*id=["']${tareaId}["'][^>]*>`, 'i');
      const taskMatch = xml.match(taskSectionRegex);
      
      if (taskMatch) {
        const taskTag = taskMatch[0];
        // Busca algo como wf:form="[...] " o form="[...] "
        const formRegex = /[:\s]form=(["'])(.*?)\1/i;
        const formMatch = taskTag.match(formRegex);
        
        if (formMatch && formMatch[2]) {
          try {
            const rawContent = formMatch[2];
            const cleanJson = rawContent.replace(/&quot;/g, '"').replace(/&apos;/g, "'");
            const parsed = JSON.parse(cleanJson);
            this.formFields.set(Array.isArray(parsed) ? parsed : []);
            return;
          } catch (e) {
            console.error('Error parseando JSON con regex fallback', e);
          }
        }
      }

      this.formFields.set([]);
    } catch (e) {
      console.error('Fallo critico en extraccion de campos', e);
      this.formFields.set([]);
    }
  }

  updateDynamicFieldValue(name: string, value: any) {
    this.formValues.update(v => ({ ...v, [name]: value }));
  }

  guardarDatosFormulario() {
    const solicitud = this.solicitud();
    if (!solicitud || this.isSubmitting) return;

    this.isSubmitting = true;
    const request: CambiarEstadoRequest = {
      nuevoEstado: solicitud.estado as CambiarEstadoRequest.NuevoEstadoEnum,
      comentario: 'Actualización manual de campos del formulario',
      datosFormulario: this.formValues()
    };

    this.workflowService.cambiarEstado(solicitud.id!, request).subscribe({
      next: (res) => {
        this.isSubmitting = false;
        if (res.datos) {
          this.solicitud.set(res.datos as SolicitudResponse);
        }
      },
      error: (err) => {
        this.isSubmitting = false;
        console.error('Error guardando formulario', err);
      }
    });
  }

  toggleVoice() {
    if (this.voiceService.isListening()) {
      this.stopVoiceFormFilling();
    } else {
      this.startVoiceFormFilling();
    }
  }

  startVoiceFormFilling() {
    this.voiceService.start();
  }

  stopVoiceFormFilling() {
    this.voiceService.stop();
    const transcript = this.voiceService.transcript();
    
    if (transcript && transcript.trim()) {
      this.processTranscriptWithAi(transcript);
    }
  }

  private processTranscriptWithAi(text: string) {
    const s = this.solicitud();
    if (!s) return;

    this.isAiFilling.set(true);
    
    const fieldsDescription = this.formFields().map(f => `- ${f.label} (ID: ${f.name}, Tipo: ${f.type})`).join('\n');

    const prompt = `
[CONTEXTO]
Estoy rellenando un formulario técnico para la solicitud ${s.codigoSeguimiento}.
Etapa: ${s.tareaActualNombre}.

[CAMPOS DISPONIBLES]
${fieldsDescription}

[DICTADO DEL USUARIO]
"${text}"

[INSTRUCCIÓN]
Usa la herramienta 'rellenarFormularioTool' para mapear los datos del dictado a los campos del formulario. 
Si el usuario no mencionó algún campo, ignóralo. 
Responde confirmando qué campos has detectado.
`;

    this.aiService.enviarMensajeUsuario({
      mensaje: prompt,
      usuarioId: this.authService.currentUser()?.username || 'admin'
    }).subscribe({
      next: (res) => {
        this.isAiFilling.set(false);
        // Recargar la solicitud para ver los cambios aplicados por la IA vía Tool
        this.cargarDependencias(s.id!);
        this.voiceService.clear();
      },
      error: (err) => {
        this.isAiFilling.set(false);
        console.error('Error en el llenado por voz con IA', err);
      }
    });
  }

  private cargarCatalogoDepartamentos() {
    this.workflowSupportService.obtenerCatalogoDepartamentos().subscribe({
      next: (catalogo) => {
        if (catalogo.length > 0) {
          this.departamentosCatalogo.set(catalogo);
          this.sincronizarDepartamentoSeleccionado();
        }
      },
      error: () => {
        this.departamentosCatalogo.set(this.fallbackDepartamentos);
        this.sincronizarDepartamentoSeleccionado();
      }
    });
  }

  private sincronizarDepartamentoSeleccionado() {
    const catalogo = this.departamentosCatalogo();
    const solicitud = this.solicitud();
    const sugerido = this.recomendacion()?.departamentoSugerido;

    if (sugerido && catalogo.includes(sugerido)) {
      this.reasignarForm.patchValue({ nuevoDepartamento: sugerido });
      return;
    }

    if (solicitud?.departamentoActual && catalogo.includes(solicitud.departamentoActual)) {
      this.reasignarForm.patchValue({ nuevoDepartamento: solicitud.departamentoActual });
      return;
    }

    this.reasignarForm.patchValue({ nuevoDepartamento: catalogo[0] || 'Sistemas' });
  }

  cargarDependencias(id: string) {
    this.cargando.set(true);
    this.errorCarga.set(null);
    this.workflowService.obtenerPorId(id).subscribe({
      next: (res) => {
        this.cargando.set(false);
        if (res.datos) {
          const solicitud = res.datos as SolicitudResponse;
          this.solicitud.set(solicitud);
          this.formValues.set(solicitud.datosFormulario || {});
          
          if (solicitud.workflowDefinitionId && solicitud.tareaActualId) {
            this.cargarConfiguracionFormulario(solicitud.workflowDefinitionId, solicitud.tareaActualId);
          }

          if (
            solicitud.departamentoActual
            && this.departamentosCatalogo().includes(solicitud.departamentoActual)
          ) {
            this.reasignarForm.patchValue({
              nuevoDepartamento: solicitud.departamentoActual
            });
          } else {
            this.reasignarForm.patchValue({
              nuevoDepartamento: this.departamentosCatalogo()[0] || 'Sistemas'
            });
          }

          this.sincronizarDepartamentoSeleccionado();
          this.ejecutarAnalisisPredictivo(id);
        } else {
          this.errorCarga.set("Los datos devueltos por el servidor son inválidos o están incompletos.");
        }
      },
      error: (err: any) => {
        this.cargando.set(false);
        console.error('Error fetching details', err);
        const msg = err.error?.mensaje || err.message || "Error al conectar con el servidor.";
        this.errorCarga.set(`No se pudo cargar la solicitud: ${msg}`);
      }
    });
  }

  private ejecutarAnalisisPredictivo(id: string) {
    this.loadingPredictivo.set(true);
    this.workflowSupportService.obtenerAnalisisPredictivo(id).subscribe({
      next: (pred) => {
        this.prediccionIA.set(pred);
        this.loadingPredictivo.set(false);
      },
      error: (err) => {
        console.warn('Error en análisis predictivo TensorFlow', err);
        this.loadingPredictivo.set(false);
      }
    });
  }

  cargarRecomendacion(id: string) {
    const user = this.authService.currentUser();
    if (!user || (user.rol !== 'REVISOR' && user.rol !== 'ADMINISTRADOR')) {
      this.recomendacion.set(null);
      return;
    }

    this.cargandoRecomendacion.set(true);
    this.workflowSupportService.obtenerRecomendacionReasignacion(id).subscribe({
      next: (recomendacion) => {
        this.cargandoRecomendacion.set(false);
        this.recomendacion.set(recomendacion);
        this.sincronizarDepartamentoSeleccionado();
      },
      error: () => {
        this.cargandoRecomendacion.set(false);
        this.recomendacion.set(null);
      }
    });
  }

  colaPendienteEntries(): Array<{ departamento: string; pendientes: number }> {
    const cola = this.recomendacion()?.colaPendiente || {};
    return Object.entries(cola)
      .map(([departamento, pendientes]) => ({
        departamento,
        pendientes: Number(pendientes)
      }))
      .sort((a, b) => a.pendientes - b.pendientes);
  }

  cambiarEstado(estadoDestino: string) {
    const user = this.authService.currentUser();
    if (this.form.invalid || !this.solicitud() || !user) return;
    
    this.isSubmitting = true;
    const request: CambiarEstadoRequest = {
      nuevoEstado: estadoDestino as CambiarEstadoRequest.NuevoEstadoEnum,
      comentario: this.form.value.comentario || undefined
    };

    this.workflowService.cambiarEstado(this.solicitud()!.id!, request).subscribe({
      next: (res) => {
        this.isSubmitting = false;
        if (res.datos) {
          this.solicitud.set(res.datos as SolicitudResponse);
          this.form.reset();
        }
      },
      error: (err: any) => {
        this.isSubmitting = false;
        console.error('Error cambiando estado', err);
      }
    });
  }

  asignarUsuario() {
    const user = this.authService.currentUser();
    if (this.asignarForm.invalid || !this.solicitud() || !user) return;

    const entrada = this.asignarForm.value.usuarioAsignado || '';
    const usuarioAsignado = this.resolverUsernameAsignable(entrada);
    if (!usuarioAsignado) {
      this.errorAsignacion.set('Selecciona un usuario válido por nombre o username');
      return;
    }

    this.errorAsignacion.set(null);
    
    this.isSubmitting = true;
    const req: AsignarUsuarioRequest = {
      usuarioAsignado
    };
    
    this.workflowService.asignarUsuario(this.solicitud()!.id!, req).subscribe({
      next: (res) => {
        this.isSubmitting = false;
        if (res.datos) {
          this.solicitud.set(res.datos as SolicitudResponse);
          this.asignarForm.reset();
          this.errorAsignacion.set(null);
        }
      },
      error: (err: any) => {
        this.isSubmitting = false;
        this.errorAsignacion.set('No se pudo asignar el usuario seleccionado');
        console.error(err);
      }
    });
  }

  solicitarConfirmacionReasignacion() {
    const user = this.authService.currentUser();
    const solicitud = this.solicitud();
    if (this.reasignarForm.invalid || !solicitud || !user) {
      return;
    }

    const desde = solicitud.departamentoActual || 'SIN_DEPARTAMENTO';
    const hacia = (this.reasignarForm.value.nuevoDepartamento || '').trim();

    if (!hacia) {
      this.errorReasignacion.set('Selecciona un departamento de destino valido');
      return;
    }

    if (desde.toLowerCase() === hacia.toLowerCase()) {
      this.errorReasignacion.set('Debes seleccionar un departamento distinto al actual');
      return;
    }

    this.errorReasignacion.set(null);
    this.resumenReasignacion.set({
      desde,
      hacia,
      comentario: (this.reasignarForm.value.comentario || '').trim() || undefined
    });
    this.modalConfirmacionReasignacion.set(true);
  }

  cancelarConfirmacionReasignacion() {
    this.modalConfirmacionReasignacion.set(false);
    this.resumenReasignacion.set(null);
  }

  confirmarReasignacion() {
    const user = this.authService.currentUser();
    const solicitud = this.solicitud();
    const resumen = this.resumenReasignacion();

    if (!user || !solicitud || !resumen) {
      return;
    }

    this.errorReasignacion.set(null);
    this.isSubmitting = true;

    const req: ReasignarDepartamentoRequest = {
      nuevoDepartamento: resumen.hacia,
      comentario: resumen.comentario
    };

    this.workflowService.reasignarDepartamento(solicitud.id!, req).subscribe({
      next: (res) => {
        this.isSubmitting = false;
        this.modalConfirmacionReasignacion.set(false);
        this.resumenReasignacion.set(null);

        if (res.datos) {
          const actualizada = res.datos as SolicitudResponse;
          this.solicitud.set(actualizada);
          this.reasignarForm.patchValue({
            nuevoDepartamento: actualizada.departamentoActual || this.departamentosCatalogo()[0] || 'Sistemas',
            comentario: ''
          });

          if (actualizada.id) {
            this.cargarRecomendacion(actualizada.id);
          }
        }
      },
      error: (err: any) => {
        this.isSubmitting = false;
        this.modalConfirmacionReasignacion.set(false);
        this.resumenReasignacion.set(null);
        this.errorReasignacion.set('No se pudo completar la transferencia de departamento');
        console.error(err);
      }
    });
  }

  esEventoTransferencia(evento: EventoHistorialView): boolean {
    const comentario = (evento.comentario || '').toLowerCase();
    return (
      comentario.includes('reasignado de')
      || comentario.includes('reasignacion')
      || comentario.includes('transfer')
    );
  }

  etiquetaEventoHistorial(evento: EventoHistorialView): 'TRANSFERENCIA' | 'CAMBIO_ESTADO' | 'ACTUALIZACION' {
    if (this.esEventoTransferencia(evento)) {
      return 'TRANSFERENCIA';
    }

    if (evento.estadoAnterior && evento.estadoNuevo && evento.estadoAnterior !== evento.estadoNuevo) {
      return 'CAMBIO_ESTADO';
    }

    return 'ACTUALIZACION';
  }

  formatoUsuarioAsignable(usuario: AdminUser): string {
    return `${usuario.nombreCompleto} (${usuario.username})`;
  }

  private cargarUsuariosAsignables() {
    const user = this.authService.currentUser();
    if (!user || user.rol !== 'ADMINISTRADOR') {
      this.usuariosAsignables.set([]);
      return;
    }

    this.adminUsersService.listarUsuarios().subscribe({
      next: (usuarios) => {
        this.usuariosAsignables.set(usuarios);
      },
      error: () => {
        this.usuariosAsignables.set([]);
      }
    });
  }

  private resolverUsernameAsignable(entradaRaw: string): string | null {
    const entrada = (entradaRaw || '').trim();
    if (!entrada) {
      return null;
    }

    const usuarios = this.usuariosAsignables();
    if (usuarios.length === 0) {
      return entrada;
    }

    const porUsername = usuarios.find(
      (usuario) => usuario.username.toLowerCase() === entrada.toLowerCase()
    );
    if (porUsername) {
      return porUsername.username;
    }

    const usernameEnParentesis = entrada.match(/\(([^)]+)\)\s*$/)?.[1]?.trim();
    if (usernameEnParentesis) {
      const usuario = usuarios.find(
        (item) => item.username.toLowerCase() === usernameEnParentesis.toLowerCase()
      );
      return usuario?.username || usernameEnParentesis;
    }

    const coincidenciasNombre = usuarios.filter(
      (usuario) => usuario.nombreCompleto.toLowerCase() === entrada.toLowerCase()
    );

    if (coincidenciasNombre.length === 1) {
      return coincidenciasNombre[0].username;
    }

    return null;
  }

  /** Format minutes remaining into human readable */
  formatMinutos(minutos: number): string {
    if (minutos < 60) return `${minutos}m`;
    const horas = Math.floor(minutos / 60);
    const mins = minutos % 60;
    if (horas < 24) return `${horas}h ${mins}m`;
    const dias = Math.floor(horas / 24);
    const horasRestantes = horas % 24;
    return `${dias}d ${horasRestantes}h`;
  }

  /** Format file size for display */
  formatFileSize(bytes: number | undefined | null): string {
    if (bytes === null || bytes === undefined) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  /** Get file type label from MIME type */
  getFileTypeLabel(type: string | undefined | null): string {
    if (!type) return 'FILE';
    if (type.includes('pdf')) return 'PDF';
    if (type.includes('image')) return 'IMG';
    if (type.includes('word') || type.includes('document')) return 'DOC';
    if (type.includes('sheet') || type.includes('excel')) return 'XLS';
    return 'TXT';
  }

  cargarDefinicionesBpm() {
    this.workflowSupportService.listarWorkflowDefinitions().subscribe({
      next: (defs) => {
        this.workflowDefinitions.set(defs);
        if (defs.length > 0) {
          this.selectedWorkflowKey.set(defs[0].key);
        }
      },
      error: (err: any) => console.error('Error loading BPMN definitions', err)
    });
  }

  iniciarProcesoBpm() {
    const s = this.solicitud();
    const key = this.selectedWorkflowKey();
    if (!s || !key) return;

    this.isSubmitting = true;
    
    this.workflowSupportService.obtenerWorkflowDefinition(key).subscribe({
      next: (def) => {
        if (!def || !def.xml) {
          this.isSubmitting = false;
          console.error('Invalid BPMN xml content');
          return;
        }

        let firstTaskId = 'Activity_Inicio';
        let firstTaskName = 'Inicio';
        
        const xml = def.xml;
        const matchUserTask = xml.match(/<bpmn:userTask\s+id="([^"]+)"(?:\s+name="([^"]+)")?/i) || 
                              xml.match(/<bpmn2?:userTask\s+id="([^"]+)"(?:\s+name="([^"]+)")?/i) ||
                              xml.match(/<bpmn:task\s+id="([^"]+)"(?:\s+name="([^"]+)")?/i);
        
        if (matchUserTask) {
          firstTaskId = matchUserTask[1];
          firstTaskName = matchUserTask[2] || firstTaskId;
        }

        this.workflowSupportService.asociarProcesoBpm(s.id!, key, firstTaskId, firstTaskName).subscribe({
          next: (res) => {
            this.isSubmitting = false;
            this.solicitud.set(res);
            
            this.vincularTicketAlDiagramaXml(def, s.codigoSeguimiento!, firstTaskId);
          },
          error: (err: any) => {
            this.isSubmitting = false;
            console.log('Error in BPMN process association (or backend completed stage):', err);
          }
        });
      },
      error: (err: any) => {
        this.isSubmitting = false;
        console.error('Error fetching BPMN definition metadata', err);
      }
    });
  }

  private vincularTicketAlDiagramaXml(def: any, ticketCode: string, taskId: string) {
    try {
      let xml = def.xml;
      
      const tagRegex = new RegExp(`(<bpmn[2]?:(?:userTask|task)[^>]*id="${taskId}"[^>]*)(>)`, 'i');
      const match = xml.match(tagRegex);
      if (match) {
        let tagContent = match[1];
        
        const solicitudesMatch = tagContent.match(/wf:solicitudes="([^"]*)"/i);
        if (solicitudesMatch) {
          const currentList = solicitudesMatch[1] ? solicitudesMatch[1].split(',') : [];
          if (!currentList.includes(ticketCode)) {
            currentList.push(ticketCode);
          }
          tagContent = tagContent.replace(/wf:solicitudes="[^"]*"/i, `wf:solicitudes="${currentList.join(',')}"`);
        } else {
          if (!tagContent.includes('wf:solicitudes')) {
            tagContent += ` wf:solicitudes="${ticketCode}"`;
          }
        }
        
        xml = xml.replace(tagRegex, `${tagContent}>`);
        
        def.xml = xml;
        const user = this.authService.currentUser()?.username || 'anonimo';
        const depto = this.solicitud()?.departamentoActual || '';
        this.workflowSupportService.guardarWorkflowDefinition(def, user, depto).subscribe({
          next: () => console.log('Diagram XML successfully synced with ticket assignment!'),
          error: (err: any) => console.error('Error syncing updated Diagram XML', err)
        });
      }
    } catch (err) {
      console.warn('Error parsing or patching diagram XML for ticket auto-assignment', err);
    }
  }
}
