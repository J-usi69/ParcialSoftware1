import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { SelectionGestureEndedEvent } from 'ng-diagram';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { WorkflowDepartamentalService } from '../../api/api/workflowDepartamental.service';
import { SolicitudResponse } from '../../api/model/solicitudResponse';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { PresenciaResumen, PresenciaUsuario, WorkflowSupportService } from '../../workflow/workflow-support.service';
import { WorkflowDiagramService } from '../../workflow/workflow-diagram.service';
import {
  EstadoWorkflow,
  EstadoSla,
  TransicionFlujo,
  DetalleEstado,
  DetalleTransicion
} from '../../models/workflow.models';

// Components
import { WorkflowDiagramComponent } from '../../components/workflow-diagram/workflow-diagram.component';
import { FlowInspectorComponent } from '../../components/flow-inspector/flow-inspector.component';
import { OnlineUsersWidgetComponent, OnlineUser } from '../../components/online-users-widget/online-users-widget.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    ReactiveFormsModule,
    WorkflowDiagramComponent,
    FlowInspectorComponent,
    OnlineUsersWidgetComponent
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css'
})
export class DashboardComponent implements OnInit, OnDestroy {
  private workflowService = inject(WorkflowDepartamentalService);
  private workflowSupportService = inject(WorkflowSupportService);
  private diagramService = inject(WorkflowDiagramService);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  authService = inject(AuthService);
  private presenciaRefreshTimer: ReturnType<typeof setInterval> | null = null;

  solicitudesBase = signal<SolicitudResponse[]>([]);
  solicitudes = computed(() => {
    const estadoFiltrado = this.filtroEstadoTabla();
    const base = this.solicitudesBase();
    if (!estadoFiltrado) {
      return base;
    }
    return base.filter((solicitud) => solicitud.estado === estadoFiltrado);
  });

  metadata = signal<Record<string, any>>({});
  presenciaResumen = signal<PresenciaResumen | null>(null);
  presenciaError = signal<string | null>(null);
  private prioridadPeso: Record<string, number> = {
    URGENTE: 0,
    ALTA: 1,
    MEDIA: 2,
    BAJA: 3
  };
  private slaPeso: Record<EstadoSla, number> = {
    VENCIDO: 0,
    POR_VENCER: 1,
    EN_TIEMPO: 2,
    CERRADO: 3
  };

  readonly estadosFlujo: EstadoWorkflow[] = ['PENDIENTE', 'EN_REVISION', 'APROBADO', 'RECHAZADO'];
  readonly estadosSlaVisibles: EstadoSla[] = ['VENCIDO', 'POR_VENCER', 'EN_TIEMPO'];

  diagramConfig = signal({
    nodeDraggingEnabled: false,
    viewportPanningEnabled: true,
    zoom: {
      min: 0.6,
      max: 1.8,
      wheelFactor: 0.05
    }
  });

  filtroEstadoTabla = signal<EstadoWorkflow | null>(null);
  estadoSeleccionadoDiagrama = signal<EstadoWorkflow | null>(null);
  transicionSeleccionadaDiagrama = signal<TransicionFlujo | null>(null);

  contadoresEstado = computed<Record<EstadoWorkflow, number>>(() => {
    const base = this.solicitudesBase();
    const conteoDesdeSolicitudes: Record<EstadoWorkflow, number> = {
      PENDIENTE: 0,
      EN_REVISION: 0,
      APROBADO: 0,
      RECHAZADO: 0
    };

    for (const solicitud of base) {
      const estado = solicitud.estado as EstadoWorkflow | undefined;
      if (estado && estado in conteoDesdeSolicitudes) {
        conteoDesdeSolicitudes[estado] += 1;
      }
    }

    const desdeMetadata = this.obtenerConteoDesdeMetadata();
    return {
      PENDIENTE: desdeMetadata.PENDIENTE ?? conteoDesdeSolicitudes.PENDIENTE,
      EN_REVISION: desdeMetadata.EN_REVISION ?? conteoDesdeSolicitudes.EN_REVISION,
      APROBADO: desdeMetadata.APROBADO ?? conteoDesdeSolicitudes.APROBADO,
      RECHAZADO: desdeMetadata.RECHAZADO ?? conteoDesdeSolicitudes.RECHAZADO
    };
  });

  contadoresSla = computed<Record<EstadoSla, number>>(() => {
    const base = this.solicitudesBase();
    const conteoDesdeSolicitudes: Record<EstadoSla, number> = {
      VENCIDO: 0,
      POR_VENCER: 0,
      EN_TIEMPO: 0,
      CERRADO: 0
    };

    for (const solicitud of base) {
      const estadoSla = solicitud.estadoSla as EstadoSla | undefined;
      if (estadoSla && estadoSla in conteoDesdeSolicitudes) {
        conteoDesdeSolicitudes[estadoSla] += 1;
      }
    }

    const desdeMetadata = this.obtenerConteoSlaDesdeMetadata();
    return {
      VENCIDO: desdeMetadata.VENCIDO ?? conteoDesdeSolicitudes.VENCIDO,
      POR_VENCER: desdeMetadata.POR_VENCER ?? conteoDesdeSolicitudes.POR_VENCER,
      EN_TIEMPO: desdeMetadata.EN_TIEMPO ?? conteoDesdeSolicitudes.EN_TIEMPO,
      CERRADO: desdeMetadata.CERRADO ?? conteoDesdeSolicitudes.CERRADO
    };
  });

  /** Online users mapped to the widget's input interface */
  onlineUsersForWidget = computed<OnlineUser[]>(() => {
    const visibles = this.presenciaResumen()?.usuariosOnline ?? [];
    return visibles.map(u => ({
      username: u.username,
      nombreCompleto: u.nombreCompleto,
      rol: u.rol,
      departamento: u.departamento,
      avatarUrl: (u as any).avatarUrl,
      ultimoLatido: u.ultimoLatido
    }));
  });

  totalOnlineSistema = computed(() =>
    this.presenciaResumen()?.totalOnlineSistema ?? 0
  );

  estadoObjetivoSeleccionado = computed<EstadoWorkflow | null>(() => {
    const estado = this.estadoSeleccionadoDiagrama();
    if (estado) {
      return estado;
    }
    return this.transicionSeleccionadaDiagrama()?.hacia ?? null;
  });

  solicitudObjetivoSeleccionada = computed<SolicitudResponse | null>(() => {
    const estado = this.estadoObjetivoSeleccionado();
    if (!estado) {
      return null;
    }
    return this.solicitudesBase().find((solicitud) => solicitud.estado === estado) ?? null;
  });

  /** Computed details for the inspector */
  detalleEstadoSeleccionado = computed<DetalleEstado | null>(() => {
    const estado = this.estadoSeleccionadoDiagrama();
    if (!estado) return null;
    return this.diagramService.buildDetalleEstado(estado, this.contadoresEstado());
  });

  detalleTransicionSeleccionada = computed<DetalleTransicion | null>(() => {
    const transicion = this.transicionSeleccionadaDiagrama();
    if (!transicion) return null;
    return this.diagramService.buildDetalleTransicion(transicion, this.contadoresEstado());
  });

  searchControl = this.fb.control('');

  ngOnInit() {
    this.cargarEstadisticas();
    this.cargarSolicitudes();
    this.iniciarMonitoreoPresencia();
  }

  ngOnDestroy() {
    this.detenerMonitoreoPresencia();
  }

  cargarEstadisticas() {
    const user = this.authService.currentUser();
    if (!user) return;

    this.workflowService.obtenerEstadisticas().subscribe({
      next: (res) => {
        if (res.datos) {
          this.metadata.set(res.datos);
        }
      },
      error: (err) => console.error('Error fetching stats', err)
    });
  }

  cargarSolicitudes() {
    const user = this.authService.currentUser();
    if (!user) return;

    let obs;
    if (user.rol === 'SOLICITANTE') {
      obs = this.workflowService.listarPorUsuario(user.username);
    } else if (user.rol === 'REVISOR') {
      obs = this.workflowService.listarPorDepartamento(user.departamento);
    } else {
      obs = this.workflowService.listarTodas();
    }

    obs.subscribe({
      next: (res) => {
        if (res.datos) {
          this.solicitudesBase.set(this.ordenarSolicitudes(res.datos));
        }
      },
      error: (err) => console.error('Error fetching solicitudes', err)
    });
  }

  buscarSolicitudes() {
    const query = this.searchControl.value;
    if (!query || query.trim() === '') {
      this.cargarSolicitudes();
      return;
    }

    this.workflowService.buscarPorTitulo(query.trim()).subscribe({
      next: (res) => {
        if (res.datos && res.datos.length > 0) {
          this.solicitudesBase.set(this.ordenarSolicitudes(res.datos));
        } else {
          this.workflowService.obtenerPorCodigo(query.trim().toUpperCase()).subscribe({
            next: (resCod) => {
              if (resCod.datos) {
                this.solicitudesBase.set([resCod.datos as SolicitudResponse]);
              } else {
                this.solicitudesBase.set([]);
              }
            },
            error: () => this.solicitudesBase.set([])
          });
        }
      },
      error: (err) => console.error('Error searching', err)
    });
  }

  onDiagramSelectionEnded(event: SelectionGestureEndedEvent) {
    if (event.nodes.length > 0) {
      const ultimoNodoSeleccionado = event.nodes.at(-1);
      if (!ultimoNodoSeleccionado) return;

      const estado = this.diagramService.getEstadoForNode(ultimoNodoSeleccionado.id);
      if (!estado) return;

      this.estadoSeleccionadoDiagrama.set(estado);
      this.transicionSeleccionadaDiagrama.set(null);
      return;
    }

    if (event.edges.length > 0) {
      const ultimaAristaSeleccionada = event.edges.at(-1);
      if (!ultimaAristaSeleccionada) return;

      const transicion = this.diagramService.getTransicionForEdge(ultimaAristaSeleccionada.id);
      if (!transicion) return;

      this.transicionSeleccionadaDiagrama.set(transicion);
      this.estadoSeleccionadoDiagrama.set(null);
      return;
    }

    this.limpiarSeleccionDiagrama();
  }

  etiquetaEstado(estado: EstadoWorkflow): string {
    return this.diagramService.etiquetaEstado(estado);
  }

  etiquetaSla(estadoSla?: string): string {
    if (!estadoSla) return 'SIN_SLA';
    return estadoSla.replace('_', ' ');
  }

  claseSla(estadoSla?: string): string {
    switch (estadoSla as EstadoSla | undefined) {
      case 'VENCIDO':
        return 'bg-red-500 text-white';
      case 'POR_VENCER':
        return 'bg-amber-200 text-amber-900';
      case 'EN_TIEMPO':
        return 'bg-emerald-200 text-emerald-900';
      case 'CERRADO':
        return 'bg-slate-200 text-slate-700';
      default:
        return 'bg-slate-100 text-slate-700';
    }
  }

  estadoEstaActivoEnTabla(estado: EstadoWorkflow): boolean {
    return this.filtroEstadoTabla() === estado;
  }

  aplicarFiltroEstado(estado: EstadoWorkflow, enfocarRegistros = false) {
    this.filtroEstadoTabla.set(estado);
    if (enfocarRegistros) {
      this.desplazarARegistros();
    }
  }

  limpiarFiltroEstado() {
    this.filtroEstadoTabla.set(null);
  }

  limpiarSeleccionDiagrama() {
    this.estadoSeleccionadoDiagrama.set(null);
    this.transicionSeleccionadaDiagrama.set(null);
  }

  entrarAlEstadoDesdeSeleccion() {
    const estadoObjetivo = this.estadoObjetivoSeleccionado();
    if (!estadoObjetivo) return;
    this.aplicarFiltroEstado(estadoObjetivo, true);
  }

  abrirSolicitudObjetivoSeleccionada() {
    const solicitud = this.solicitudObjetivoSeleccionada();
    if (!solicitud?.id) return;
    this.router.navigate(['/detalle', solicitud.id]);
  }

  private desplazarARegistros() {
    const seccionRegistros = document.getElementById('registros-workflow');
    seccionRegistros?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private obtenerConteoDesdeMetadata(): Partial<Record<EstadoWorkflow, number>> {
    const data = this.metadata();
    const counts = data?.['porEstado'] || data || {};
    const estadoKeys: EstadoWorkflow[] = ['PENDIENTE', 'EN_REVISION', 'APROBADO', 'RECHAZADO'];

    const result: Partial<Record<EstadoWorkflow, number>> = {};
    for (const estado of estadoKeys) {
      const valor = counts[estado];
      if (typeof valor === 'number') {
        result[estado] = valor;
      }
    }

    return result;
  }

  private obtenerConteoSlaDesdeMetadata(): Partial<Record<EstadoSla, number>> {
    const data = this.metadata();
    const counts = data?.['porSla'] || {};
    const slaKeys: EstadoSla[] = ['VENCIDO', 'POR_VENCER', 'EN_TIEMPO', 'CERRADO'];

    const result: Partial<Record<EstadoSla, number>> = {};
    for (const estadoSla of slaKeys) {
      const valor = counts[estadoSla];
      if (typeof valor === 'number') {
        result[estadoSla] = valor;
      }
    }

    return result;
  }

  private ordenarSolicitudes(solicitudes: SolicitudResponse[]): SolicitudResponse[] {
    return [...solicitudes].sort((a, b) => {
      const slaA = (a.estadoSla as EstadoSla | undefined) ?? 'EN_TIEMPO';
      const slaB = (b.estadoSla as EstadoSla | undefined) ?? 'EN_TIEMPO';
      const pesoSlaA = this.slaPeso[slaA] ?? 99;
      const pesoSlaB = this.slaPeso[slaB] ?? 99;
      if (pesoSlaA !== pesoSlaB) {
        return pesoSlaA - pesoSlaB;
      }

      const pesoA = this.prioridadPeso[a.prioridad || 'MEDIA'] ?? 99;
      const pesoB = this.prioridadPeso[b.prioridad || 'MEDIA'] ?? 99;
      if (pesoA !== pesoB) {
        return pesoA - pesoB;
      }

      const fechaA = a.fechaCreacion ? new Date(a.fechaCreacion).getTime() : 0;
      const fechaB = b.fechaCreacion ? new Date(b.fechaCreacion).getTime() : 0;
      return fechaB - fechaA;
    });
  }

  private iniciarMonitoreoPresencia() {
    const user = this.authService.currentUser();
    if (!user) return;

    this.cargarResumenPresencia();

    if (this.presenciaRefreshTimer) return;

    this.presenciaRefreshTimer = setInterval(() => {
      this.cargarResumenPresencia();
    }, 20000);
  }

  private detenerMonitoreoPresencia() {
    if (!this.presenciaRefreshTimer) return;
    clearInterval(this.presenciaRefreshTimer);
    this.presenciaRefreshTimer = null;
  }

  private cargarResumenPresencia() {
    this.workflowSupportService.obtenerResumenPresencia().subscribe({
      next: (resumen) => {
        this.presenciaResumen.set(resumen);
        this.presenciaError.set(null);
      },
      error: () => {
        this.presenciaError.set('No se pudo sincronizar la presencia en este momento.');
      }
    });
  }
}
