import { Component, computed, inject, Injector, OnDestroy, OnInit, signal } from '@angular/core';
import { NgDiagramComponent, SelectionGestureEndedEvent, initializeModel, provideNgDiagram } from 'ng-diagram';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { WorkflowDepartamentalService } from '../../api/api/workflowDepartamental.service';
import { SolicitudResponse } from '../../api/model/solicitudResponse';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { PresenciaResumen, PresenciaUsuario, WorkflowSupportService } from '../../workflow/workflow-support.service';

type EstadoWorkflow = 'PENDIENTE' | 'EN_REVISION' | 'APROBADO' | 'RECHAZADO';
type EstadoSla = 'EN_TIEMPO' | 'POR_VENCER' | 'VENCIDO' | 'CERRADO';

interface TransicionFlujo {
  id: string;
  desde: EstadoWorkflow;
  hacia: EstadoWorkflow;
  titulo: string;
  descripcion: string;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [NgDiagramComponent, DatePipe, RouterLink, ReactiveFormsModule],
  providers: [provideNgDiagram()],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css'
})
export class DashboardComponent implements OnInit, OnDestroy {
  private workflowService = inject(WorkflowDepartamentalService);
  private workflowSupportService = inject(WorkflowSupportService);
  private fb = inject(FormBuilder);
  private injector = inject(Injector);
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
  private readonly estadoPorNodoId: Record<string, EstadoWorkflow> = {
    'n-pendiente': 'PENDIENTE',
    'n-revision': 'EN_REVISION',
    'n-aprobado': 'APROBADO',
    'n-rechazado': 'RECHAZADO'
  };
  private readonly descripcionEstadoPorCodigo: Record<EstadoWorkflow, string> = {
    PENDIENTE: 'Solicitud registrada, esperando asignacion inicial para analisis.',
    EN_REVISION: 'Caso en evaluacion activa por el departamento responsable.',
    APROBADO: 'Flujo validado y cerrado con resultado favorable.',
    RECHAZADO: 'Flujo finalizado con observaciones y resultado no favorable.'
  };
  private readonly transicionesPorArista: Record<string, TransicionFlujo> = {
    't-pendiente-revision': {
      id: 't-pendiente-revision',
      desde: 'PENDIENTE',
      hacia: 'EN_REVISION',
      titulo: 'Ingreso a revision',
      descripcion: 'El caso deja la bandeja de espera y entra a evaluacion departamental.'
    },
    't-revision-aprobado': {
      id: 't-revision-aprobado',
      desde: 'EN_REVISION',
      hacia: 'APROBADO',
      titulo: 'Cierre aprobado',
      descripcion: 'El analisis confirma cumplimiento y la solicitud se da por finalizada.'
    },
    't-revision-rechazado': {
      id: 't-revision-rechazado',
      desde: 'EN_REVISION',
      hacia: 'RECHAZADO',
      titulo: 'Cierre rechazado',
      descripcion: 'La validacion detecta observaciones y se cierra con rechazo.'
    }
  };

  diagramModel = signal<any>(initializeModel());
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

  usuariosOnlineVisibles = computed<PresenciaUsuario[]>(() =>
    this.presenciaResumen()?.usuariosOnline ?? []
  );

  usuariosOnlineDepartamento = computed<PresenciaUsuario[]>(() =>
    this.presenciaResumen()?.usuariosDepartamento ?? []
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

  detalleEstadoSeleccionado = computed(() => {
    const estado = this.estadoSeleccionadoDiagrama();
    if (!estado) {
      return null;
    }
    return {
      estado,
      etiqueta: this.etiquetaEstado(estado),
      total: this.contadoresEstado()[estado],
      descripcion: this.descripcionEstadoPorCodigo[estado]
    };
  });

  detalleTransicionSeleccionada = computed(() => {
    const transicion = this.transicionSeleccionadaDiagrama();
    if (!transicion) {
      return null;
    }
    return {
      ...transicion,
      etiquetaDesde: this.etiquetaEstado(transicion.desde),
      etiquetaHacia: this.etiquetaEstado(transicion.hacia),
      totalDestino: this.contadoresEstado()[transicion.hacia]
    };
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
          this.construirDiagrama(res.datos);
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

    // Try search by Title
    this.workflowService.buscarPorTitulo(query.trim()).subscribe({
      next: (res) => {
        if (res.datos && res.datos.length > 0) {
          this.solicitudesBase.set(this.ordenarSolicitudes(res.datos));
        } else {
          // Fallback to Codigo if title misses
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
      if (!ultimoNodoSeleccionado) {
        return;
      }

      const estado = this.estadoPorNodoId[ultimoNodoSeleccionado.id];
      if (!estado) {
        return;
      }

      this.estadoSeleccionadoDiagrama.set(estado);
      this.transicionSeleccionadaDiagrama.set(null);
      return;
    }

    if (event.edges.length > 0) {
      const ultimaAristaSeleccionada = event.edges.at(-1);
      if (!ultimaAristaSeleccionada) {
        return;
      }

      const transicion = this.transicionesPorArista[ultimaAristaSeleccionada.id];
      if (!transicion) {
        return;
      }

      this.transicionSeleccionadaDiagrama.set(transicion);
      this.estadoSeleccionadoDiagrama.set(null);
      return;
    }

    this.limpiarSeleccionDiagrama();
  }

  etiquetaEstado(estado: EstadoWorkflow): string {
    return estado.replace('_', ' ');
  }

  etiquetaSla(estadoSla?: string): string {
    if (!estadoSla) {
      return 'SIN_SLA';
    }
    return estadoSla.replace('_', ' ');
  }

  etiquetaUltimoLatido(isoDate?: string): string {
    if (!isoDate) {
      return '-';
    }

    const diffMs = Date.now() - new Date(isoDate).getTime();
    const diffSeg = Math.max(0, Math.floor(diffMs / 1000));
    if (diffSeg < 60) {
      return `hace ${diffSeg}s`;
    }

    const diffMin = Math.floor(diffSeg / 60);
    if (diffMin < 60) {
      return `hace ${diffMin}m`;
    }

    const diffHora = Math.floor(diffMin / 60);
    return `hace ${diffHora}h`;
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
    if (!estadoObjetivo) {
      return;
    }

    this.aplicarFiltroEstado(estadoObjetivo, true);
  }

  abrirSolicitudObjetivoSeleccionada() {
    const solicitud = this.solicitudObjetivoSeleccionada();
    if (!solicitud?.id) {
      return;
    }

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
    if (!user) {
      return;
    }

    this.cargarResumenPresencia();

    if (this.presenciaRefreshTimer) {
      return;
    }

    this.presenciaRefreshTimer = setInterval(() => {
      this.cargarResumenPresencia();
    }, 20000);
  }

  private detenerMonitoreoPresencia() {
    if (!this.presenciaRefreshTimer) {
      return;
    }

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

  construirDiagrama(stats: any) {
    const counts = stats?.['porEstado'] || stats || {};

    const pendCount = counts['PENDIENTE'] || 0;
    const revCount = counts['EN_REVISION'] || 0;
    const appCount = counts['APROBADO'] || 0;
    const rejCount = counts['RECHAZADO'] || 0;

    this.diagramModel.set(initializeModel({
      nodes: [
        { id: 'n-pendiente', position: { x: 80, y: 170 }, data: { label: `PENDIENTE [${pendCount}]` } },
        { id: 'n-revision', position: { x: 380, y: 170 }, data: { label: `EN REVISION [${revCount}]` } },
        { id: 'n-aprobado', position: { x: 680, y: 70 }, data: { label: `APROBADO [${appCount}]` } },
        { id: 'n-rechazado', position: { x: 680, y: 270 }, data: { label: `RECHAZADO [${rejCount}]` } },
      ],
      edges: [
        {
          id: 't-pendiente-revision',
          source: 'n-pendiente',
          sourcePort: 'port-right',
          targetPort: 'port-left',
          target: 'n-revision',
          data: {},
        },
        {
          id: 't-revision-aprobado',
          source: 'n-revision',
          sourcePort: 'port-right',
          targetPort: 'port-left',
          target: 'n-aprobado',
          data: {},
        },
        {
          id: 't-revision-rechazado',
          source: 'n-revision',
          sourcePort: 'port-right',
          targetPort: 'port-left',
          target: 'n-rechazado',
          data: {},
        },
      ],
    }, this.injector));
  }
}
