import { Component, inject, OnInit, signal, computed, effect } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormField, form, submit, required, maxLength } from '@angular/forms/signals';
import { WorkflowDepartamentalService } from '../../api/api/workflowDepartamental.service';
import { SolicitudResponse } from '../../api/model/solicitudResponse';
import { CambiarEstadoRequest } from '../../api/model/cambiarEstadoRequest';
import { AsignarUsuarioRequest } from '../../api/model/asignarUsuarioRequest';
import { ReasignarDepartamentoRequest } from '../../api/model/reasignarDepartamentoRequest';
import { DatePipe } from '@angular/common';
import { AuthService } from '../../auth/auth.service';
import {
  ReasignacionRecomendacion,
  WorkflowSupportService,
  PresenciaUsuario
} from '../../workflow/workflow-support.service';
import { AdminUser, AdminUsersService } from '../../admin/admin-users.service';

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
  imports: [RouterLink, DatePipe, FormField],
  templateUrl: './detalle-solicitud.component.html'
})
export class DetalleSolicitudComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private workflowService = inject(WorkflowDepartamentalService);
  private workflowSupportService = inject(WorkflowSupportService);
  private adminUsersService = inject(AdminUsersService);
  authService = inject(AuthService);

  solicitud = signal<SolicitudResponse | null>(null);

  /** Collaborative Presence: Global Signal */
  presenciaResumen = this.workflowSupportService.presenciaResumen;
  private paramMapSignal = toSignal(this.route.paramMap);
  private idSignal = computed(() => this.paramMapSignal()?.get('id'));
  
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
  
  estadoModel = signal({ comentario: '' });
  estadoForm = form(this.estadoModel, (s) => {
    required(s.comentario);
    maxLength(s.comentario, 250);
  });

  asignarModel = signal({ usuarioAsignado: '' });
  asignarForm = form(this.asignarModel, (s) => {
    required(s.usuarioAsignado);
  });

  reasignarModel = signal({ nuevoDepartamento: 'Sistemas', comentario: '' });
  reasignarForm = form(this.reasignarModel, (s) => {
    required(s.nuevoDepartamento);
  });

  isSubmitting = false;

  constructor() {
    effect((onCleanup) => {
      const id = this.idSignal();
      if (!id) return;

      this.cargarDependencias(id);
      this.cargarRecomendacion(id);

      const timerId = setInterval(() => {
        this.syncSilencioso();
      }, 5000);

      onCleanup(() => clearInterval(timerId));
    });
  }

  ngOnInit() {
    this.cargarCatalogoDepartamentos();
    this.cargarUsuariosAsignables();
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
          }
        }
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
      this.reasignarModel.update(m => ({ ...m, nuevoDepartamento: sugerido }));
      return;
    }

    if (solicitud?.departamentoActual && catalogo.includes(solicitud.departamentoActual)) {
      this.reasignarModel.update(m => ({ ...m, nuevoDepartamento: solicitud.departamentoActual! }));
      return;
    }

    this.reasignarModel.update(m => ({ ...m, nuevoDepartamento: catalogo[0] || 'Sistemas' }));
  }

  cargarDependencias(id: string) {
    this.workflowService.obtenerPorId(id).subscribe({
      next: (res) => {
        if (res.datos) {
          const solicitud = res.datos as SolicitudResponse;
          this.solicitud.set(solicitud);

          if (
            solicitud.departamentoActual
            && this.departamentosCatalogo().includes(solicitud.departamentoActual)
          ) {
            this.reasignarModel.update(m => ({ ...m, nuevoDepartamento: solicitud.departamentoActual! }));
          } else {
            this.reasignarModel.update(m => ({ ...m, nuevoDepartamento: this.departamentosCatalogo()[0] || 'Sistemas' }));
          }

          this.sincronizarDepartamentoSeleccionado();
        }
      },
      error: (err) => console.error('Error fetching details', err)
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
    if (this.estadoForm().invalid() || !this.solicitud() || !user) return;
    
    submit(this.estadoForm, async () => {
      this.isSubmitting = true;
      const request: CambiarEstadoRequest = {
        nuevoEstado: estadoDestino as CambiarEstadoRequest.NuevoEstadoEnum,
        comentario: this.estadoModel().comentario || undefined
      };

      this.workflowService.cambiarEstado(this.solicitud()!.id!, request).subscribe({
        next: (res) => {
          this.isSubmitting = false;
          if (res.datos) {
            this.solicitud.set(res.datos as SolicitudResponse);
            this.estadoForm().reset();
          }
        },
        error: (err) => {
          this.isSubmitting = false;
          console.error('Error cambiando estado', err);
        }
      });
    });
  }

  asignarUsuario() {
    submit(this.asignarForm, async () => {
      const user = this.authService.currentUser();
      if (!this.solicitud() || !user) return;

      const entrada = this.asignarModel().usuarioAsignado || '';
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
            this.asignarForm().reset();
            this.errorAsignacion.set(null);
          }
        },
        error: (err) => {
          this.isSubmitting = false;
          this.errorAsignacion.set('No se pudo asignar el usuario seleccionado');
          console.error(err);
        }
      });
    });
  }

  solicitarConfirmacionReasignacion() {
    submit(this.reasignarForm, async () => {
      const user = this.authService.currentUser();
      const solicitud = this.solicitud();
      if (!solicitud || !user) {
        return;
      }

      const desde = solicitud.departamentoActual || 'SIN_DEPARTAMENTO';
      const hacia = (this.reasignarModel().nuevoDepartamento || '').trim();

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
        comentario: (this.reasignarModel().comentario || '').trim() || undefined
      });
      this.modalConfirmacionReasignacion.set(true);
    });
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
          this.reasignarModel.update(m => ({
            ...m,
            nuevoDepartamento: actualizada.departamentoActual || this.departamentosCatalogo()[0] || 'Sistemas',
            comentario: ''
          }));

          if (actualizada.id) {
            this.cargarRecomendacion(actualizada.id);
          }
        }
      },
      error: (err) => {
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
}
