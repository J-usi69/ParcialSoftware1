import { Component, computed, inject, OnInit, signal, effect } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { SelectionGestureEndedEvent } from 'ng-diagram';
import { of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { FormsModule } from '@angular/forms';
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

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    FormsModule,
    WorkflowDiagramComponent,
    FlowInspectorComponent
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css'
})
export class DashboardComponent implements OnInit {
  private workflowService = inject(WorkflowDepartamentalService);
  private workflowSupportService = inject(WorkflowSupportService);
  private diagramService = inject(WorkflowDiagramService);
  private router = inject(Router);
  authService = inject(AuthService);

  // Reactivity states
  private pollTick = signal(0);
  searchQuery = signal<string>('');
  searchInputValue = signal<string>('');

  estadisticasResource = rxResource({
    params: () => {
      const user = this.authService.currentUser();
      const tick = this.pollTick();
      return { user, tick };
    },
    stream: ({params}) => {
      if (!params.user) return of({ datos: {} } as any);
      return this.workflowService.obtenerEstadisticas();
    }
  });

  metadata = computed(() => (this.estadisticasResource.value() as any)?.datos || {});

  solicitudesResource = rxResource({
    params: () => {
      const user = this.authService.currentUser();
      const tick = this.pollTick();
      const query = this.searchQuery();
      return { user, tick, query };
    },
    stream: ({params}) => {
      const { user, query } = params;
      if (!user) return of({ datos: [] } as any);

      if (query && query.trim() !== '') {
        const q = query.trim();
        return this.workflowService.buscarPorTitulo(q).pipe(
          switchMap(res => {
            if (res.datos && res.datos.length > 0) return of(res);
            return this.workflowService.obtenerPorCodigo(q.toUpperCase()).pipe(
              map(resCod => ({ datos: resCod.datos ? [resCod.datos] : [] }))
            );
          }),
          catchError(() => of({ datos: [] }))
        );
      }

      if (user.rol === 'SOLICITANTE') {
        return this.workflowService.listarPorUsuario(user.username);
      } else if (user.rol === 'REVISOR') {
        return this.workflowService.listarPorDepartamento(user.departamento);
      } else {
        return this.workflowService.listarTodas();
      }
    }
  });

  solicitudesBase = computed(() => {
    const raw = (this.solicitudesResource.value() as any)?.datos || [];
    return this.ordenarSolicitudes(raw);
  });

  solicitudes = computed(() => {
    const estadoFiltrado = this.filtroEstadoTabla();
    const base = this.solicitudesBase();
    if (!estadoFiltrado) {
      return base;
    }
    return base.filter((solicitud) => solicitud.estado === estadoFiltrado);
  });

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

  

  constructor() {
    effect((onCleanup) => {
      const timerId = setInterval(() => {
        this.pollTick.update(t => t + 1);
      }, 30000); // Polling cada 30 segundos en lugar de 5 para evitar parpadeos excesivos

      onCleanup(() => clearInterval(timerId));
    });
  }

  ngOnInit() {
  }

  buscarSolicitudes() {
    this.searchQuery.set(this.searchInputValue() || '');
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

}
