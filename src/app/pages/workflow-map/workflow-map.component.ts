import {
  Component, ElementRef, OnInit, OnDestroy, ViewChild, inject,
  AfterViewInit, ApplicationRef, EnvironmentInjector, createComponent,
  ChangeDetectorRef, ViewEncapsulation,
  signal
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgClass } from '@angular/common';
import * as joint from '@joint/core';
import { catchError, forkJoin, of, Subscription } from 'rxjs';
import { WorkflowDepartamentalService } from '../../api/api/workflowDepartamental.service';
import { CambiarEstadoRequest } from '../../api/model/cambiarEstadoRequest';
import { ReasignarDepartamentoRequest } from '../../api/model/reasignarDepartamentoRequest';
import { SolicitudResponse } from '../../api/model/solicitudResponse';
import { AuthService } from '../../auth/auth.service';
import {
  PresenciaResumen,
  ReasignacionRecomendacion,
  WorkflowSupportService
} from '../../workflow/workflow-support.service';
import { WorkflowNodeComponent, NodeData } from './workflow-node.component';
import { AsistenteIAService } from '../../api/api/asistenteIA.service';

interface SideChatMessage {
  text: string;
  isAi: boolean;
}

// Custom Element Model with foreignObject (JointJS docs pattern)
class WorkflowNode extends joint.dia.Element {
  override defaults() {
    return {
      ...super.defaults,
      type: 'WorkflowNode',
      size: { width: 240, height: 110 },
      markup: [{
        tagName: 'foreignObject',
        selector: 'foreignObject',
        attributes: { overflow: 'visible' },
        children: [{
          tagName: 'div',
          selector: 'container',
          namespaceURI: 'http://www.w3.org/1999/xhtml',
          style: { width: '100%', height: '100%' }
        }]
      }],
      data: {} as NodeData,
      attrs: {
        foreignObject: { width: 'calc(w)', height: 'calc(h)' }
      }
    };
  }
}

// Custom Element View (Angular component embedded in JointJS node)
class WorkflowNodeView extends joint.dia.ElementView<WorkflowNode> {
  static appRef?: ApplicationRef;
  static injector?: EnvironmentInjector;
  static onNodeClick?: (data: NodeData) => void;

  protected get appRef(): ApplicationRef | undefined {
    return (this.constructor as typeof WorkflowNodeView).appRef;
  }

  protected get injector(): EnvironmentInjector | undefined {
    return (this.constructor as typeof WorkflowNodeView).injector;
  }

  private componentRef: ReturnType<typeof createComponent<WorkflowNodeComponent>> | null = null;
  private nodeClickSub: Subscription | null = null;
  static DATA_FLAG = 'DATA';

  override presentationAttributes() {
    return joint.dia.ElementView.addPresentationAttributes({
      data: WorkflowNodeView.DATA_FLAG
    });
  }

  override confirmUpdate(flag: number, options: Record<string, unknown>): number {
    let flags = super.confirmUpdate(flag, options);
    if (this.hasFlag(flags, WorkflowNodeView.DATA_FLAG)) {
      this.updateAngularComponent();
      flags = this.removeFlag(flags, WorkflowNodeView.DATA_FLAG);
    }
    return flags;
  }

  override render(): this {
    this.destroyAngularComponent();
    super.render();
    this.renderAngularComponent();
    return this;
  }

  private renderAngularComponent(): void {
    const container = this.findNode('container') as HTMLDivElement;
    const { appRef, injector } = this;
    if (appRef && injector) {
      this.componentRef = createComponent(WorkflowNodeComponent, {
        hostElement: container,
        environmentInjector: injector,
      });
      appRef.attachView(this.componentRef.hostView);

      this.nodeClickSub = this.componentRef.instance.nodeClicked.subscribe((data: NodeData) => {
        this.componentRef?.changeDetectorRef.detectChanges();
        const handler = (this.constructor as typeof WorkflowNodeView).onNodeClick;
        handler?.(data);
      });

      this.updateAngularComponent();
      this.componentRef.changeDetectorRef.detectChanges();
    }
  }

  override update(): void {
    super.update();
    this.updateAngularComponent();
  }

  private updateAngularComponent(): void {
    if (!this.componentRef) return;
    const data = this.model.get('data');
    if (data) {
      this.componentRef.setInput('data', data);
      this.componentRef.changeDetectorRef.detectChanges();
    }
  }

  override onRemove(): void {
    this.destroyAngularComponent();
    super.onRemove();
  }

  private destroyAngularComponent(): void {
    this.nodeClickSub?.unsubscribe();
    this.nodeClickSub = null;

    if (this.componentRef) {
      this.appRef?.detachView(this.componentRef.hostView);
      this.componentRef.destroy();
      this.componentRef = null;
    }
  }
}

function createWorkflowNodeView(
  appRef: ApplicationRef,
  injector: EnvironmentInjector,
  onNodeClick?: (data: NodeData) => void
): typeof WorkflowNodeView {
  return class extends WorkflowNodeView {
    static override appRef = appRef;
    static override injector = injector;
    static override onNodeClick = onNodeClick;
  };
}

const LANE_COLORS = ['var(--theme-primary-color)', '#3b82f6', '#8b5cf6', '#f59e0b', '#ef4444', '#06b6d4'];
const PRIORIDAD_PESO: Record<string, number> = {
  URGENTE: 0,
  ALTA: 1,
  MEDIA: 2,
  BAJA: 3,
};

interface LaneSummary {
  departamento: string;
  total: number;
  pendientes: number;
  enRevision: number;
  aprobados: number;
  rechazados: number;
  urgentes: number;
  colaboradores: number;
}

interface NodeTransitionAction {
  estado: CambiarEstadoRequest.NuevoEstadoEnum;
  label: string;
  buttonClass: string;
}

@Component({
  selector: 'app-workflow-map',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [RouterLink, NgClass],
  styles: [`
    /* ── Root fills viewport below app header (h-14 = 3.5rem) ── */
    .wf-map-root {
      display: flex;
      flex-direction: column;
      height: calc(100vh - 3.5rem);
      overflow: hidden;
      background-color: #f8fafc;
    }

    /* ── Toolbar ── */
    .wf-map-toolbar {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem 1rem;
      border-bottom: 2px solid var(--theme-border-text-color);
      background: #fff;
      z-index: 10;
      flex-shrink: 0;
      flex-wrap: wrap;
      justify-content: space-between;
    }

    /* ── Legend ── */
    .wf-map-legend {
      display: flex;
      align-items: center;
      gap: 1rem;
      padding: 0.375rem 1rem;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      font-size: 9px;
      font-family: monospace;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      flex-shrink: 0;
      overflow-x: auto;
      white-space: nowrap;
    }

    /* ── Body: canvas + sidebar side by side or stacked ── */
    .wf-map-body {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }

    @media (min-width: 768px) {
      .wf-map-body {
        flex-direction: row;
      }
    }

    /* ── Canvas fills remaining width/height ── */
    .wf-map-canvas {
      flex: 1;
      position: relative;
      overflow: hidden;
      background: #f8fafc;
      min-height: 50vh; /* Ensure canvas is usable on mobile */
    }

    /* ── Sidebar: bottom sheet on mobile, fixed width on desktop ── */
    .wf-map-sidebar {
      width: 100%;
      height: 35vh; /* Take bottom portion on mobile */
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      border-top: 2px solid var(--theme-border-text-color);
      background: #fff;
      min-height: 0;
      z-index: 20;
    }

    @media (min-width: 768px) {
      .wf-map-sidebar {
        width: 320px;
        height: auto;
        border-top: none;
        border-left: 2px solid var(--theme-border-text-color);
      }
    }

    .wf-sidebar-header {
      padding: 0.75rem 1rem;
      border-bottom: 2px solid var(--theme-border-text-color);
      background: var(--theme-border-text-color);
      color: #34d399;
      font-size: 10px;
      font-family: monospace;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      flex-shrink: 0;
    }

    /* ── Scrollable sidebar content ── */
    .wf-sidebar-scroll {
      flex: 1;
      overflow-y: auto;
      min-height: 0;
    }

    .wf-section-title {
      position: sticky;
      top: 0;
      z-index: 1;
      padding: 0.5rem 0.75rem;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      font-size: 9px;
      font-family: monospace;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #64748b;
    }

    .wf-lane-row {
      display: block;
      width: 100%;
      padding: 0.5rem 0.75rem;
      text-align: left;
      border: none;
      border-bottom: 1px solid #f1f5f9;
      background: none;
      cursor: pointer;
      transition: background 120ms, transform 120ms;
    }

    .wf-lane-row:hover {
      background: #f1f5f9;
      transform: translateY(-1px);
    }

    /* ── JointJS link overrides (ViewEncapsulation.None) ── */
    .joint-paper .joint-link .connection {
      stroke: #475569 !important;
      stroke-width: 2px !important;
      fill: none !important;
    }

    .joint-paper .joint-link:hover .connection,
    .joint-paper .joint-link.selected .connection {
      stroke: #0f766e !important;
    }

    .joint-paper .joint-link .connection-wrap,
    .joint-paper .joint-link .link-tools,
    .joint-paper .joint-link .marker-vertices,
    .joint-paper .joint-link .marker-arrowheads {
      stroke: transparent !important;
      fill: none !important;
      opacity: 0 !important;
    }

    .joint-paper .joint-link .marker-target,
    .joint-paper .joint-link .marker-source {
      fill: #475569 !important;
      stroke: #475569 !important;
    }

    .joint-paper .joint-link:hover .marker-target,
    .joint-paper .joint-link.selected .marker-target {
      fill: #0f766e !important;
      stroke: #0f766e !important;
    }
  `],
  template: `
    <div class="wf-map-root">

      <!-- Toolbar -->
      <div class="wf-map-toolbar">
        <div class="flex items-center gap-3 mr-auto flex-wrap">
          <div class="h-5 w-5 md:h-6 md:w-6 bg-emerald-500 border-2 border-slate-900 shadow-[2px_2px_0_0_var(--theme-border-text-color)] transform transition-transform hover:rotate-12"></div>
          <h2 class="text-xs md:text-sm font-black uppercase tracking-widest text-slate-900">DIAGRAMA_CALLES</h2>
          <span class="hidden md:inline-block text-[9px] font-mono font-bold bg-emerald-50 border border-emerald-500 text-emerald-700 px-2 py-0.5 uppercase rounded-sm">JOINT.JS CORE</span>
          @if (lastSyncLabel) {
            <span class="text-[8px] md:text-[9px] font-mono font-bold text-slate-500 uppercase bg-white border border-slate-200 px-1.5 py-0.5 shadow-sm">Sync {{ lastSyncLabel }}</span>
          }
        </div>

        <div class="flex items-center gap-2 flex-wrap">
          <button (click)="syncNow()" class="border-2 border-slate-900 bg-emerald-400 hover:bg-emerald-500 px-2 md:px-3 py-1 md:py-1.5 text-[9px] md:text-[10px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all active:translate-y-[2px] active:shadow-none hover:-translate-y-0.5">
            SYNC
          </button>
          <button (click)="toggleAutoSync()" class="border-2 border-slate-900 px-2 md:px-3 py-1 md:py-1.5 text-[9px] md:text-[10px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all active:translate-y-[2px] active:shadow-none hover:-translate-y-0.5"
            [ngClass]="autoSync ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'">
            AUTO {{ autoSync ? 'ON' : 'OFF' }}
          </button>

          <div class="hidden sm:flex items-center border-2 border-slate-900 shadow-[2px_2px_0_0_var(--theme-border-text-color)] bg-white ml-2">
            <button (click)="zoomOut()" class="px-3 py-1.5 font-mono font-black text-sm border-r-2 border-slate-900 hover:bg-slate-100 transition-colors active:bg-slate-200">-</button>
            <span class="px-3 py-1.5 font-mono text-[11px] font-bold min-w-[52px] text-center select-none">{{ zoomLevel }}%</span>
            <button (click)="zoomIn()" class="px-3 py-1.5 font-mono font-black text-sm border-l-2 border-slate-900 hover:bg-slate-100 transition-colors active:bg-slate-200">+</button>
          </div>

          <button (click)="resetZoom()" class="hidden sm:block border-2 border-slate-900 px-2 md:px-3 py-1 md:py-1.5 text-[9px] md:text-[10px] font-black uppercase font-mono hover:bg-slate-100 shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all active:translate-y-[2px] active:shadow-none ml-2">
            RESET
          </button>
          <button (click)="fitAll()" class="border-2 border-slate-900 bg-emerald-400 px-2 md:px-3 py-1 md:py-1.5 text-[9px] md:text-[10px] font-black uppercase font-mono hover:bg-emerald-500 shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all active:translate-y-[2px] active:shadow-none hover:-translate-y-0.5">
            FIT ALL
          </button>
          <button [routerLink]="['/']" class="border-2 border-slate-900 px-2 md:px-3 py-1 md:py-1.5 text-[9px] md:text-[10px] font-black uppercase font-mono hover:bg-slate-100 shadow-[2px_2px_0_0_#ef4444] transition-all active:translate-y-[2px] active:shadow-none ml-2 text-red-600 hover:text-red-700">
            VOLVER
          </button>
        </div>
      </div>

      <!-- Legend bar -->
      <div class="wf-map-legend">
        <span class="text-slate-500">ESTADO:</span>
        @for (item of legendItems; track item.label) {
          <span class="flex items-center gap-1">
            <span class="h-2.5 w-2.5 border" [ngClass]="item.class"></span>{{ item.label }}
          </span>
        }
        @if (loading) {
          <span class="ml-auto text-emerald-600 animate-pulse">SINCRONIZANDO...</span>
        }
        @if (!loading && errorMessage) {
          <span class="ml-auto text-red-600">{{ errorMessage }}</span>
        }
      </div>

      <!-- Main: Canvas + Sidebar -->
      <div class="wf-map-body">
        <div class="wf-map-canvas" #paperContainer
            (wheel)="onWheel($event)"
            (mousedown)="onMouseDown($event)"
            (mousemove)="onMouseMove($event)"
            (mouseup)="onMouseUp()"
            (mouseleave)="onMouseUp()"
            style="cursor: grab;">
          <div #canvas></div>
        </div>

        <aside class="wf-map-sidebar">
          <div class="wf-sidebar-header">COLABORACION Y CALLES</div>

            <div class="wf-sidebar-kpis grid grid-cols-3 gap-2 px-3 py-3 border-b-2 border-slate-200 shrink-0">
              <div class="wf-kpi-card flex flex-col items-center justify-center p-2 rounded-sm border-2 border-slate-900 bg-white shadow-[2px_2px_0_0_var(--theme-border-text-color)] transform transition-transform hover:-translate-y-0.5"><p class="text-[8px] font-mono font-black uppercase text-slate-500 mb-0.5">DEPTOS</p><p class="text-xl font-black text-slate-900 leading-none">{{ totalDepartamentos }}</p></div>
              <div class="wf-kpi-card flex flex-col items-center justify-center p-2 rounded-sm border-2 border-slate-900 bg-white shadow-[2px_2px_0_0_var(--theme-border-text-color)] transform transition-transform hover:-translate-y-0.5"><p class="text-[8px] font-mono font-black uppercase text-slate-500 mb-0.5">TAREAS</p><p class="text-xl font-black text-slate-900 leading-none">{{ totalSolicitudes }}</p></div>
              <div class="wf-kpi-card flex flex-col items-center justify-center p-2 rounded-sm border-2 border-slate-900 bg-emerald-50 shadow-[2px_2px_0_0_var(--theme-border-text-color)] transform transition-transform hover:-translate-y-0.5"><p class="text-[8px] font-mono font-black uppercase text-slate-500 mb-0.5">ONLINE</p><p class="text-xl font-black text-emerald-600 leading-none flex items-center gap-1"><span class="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-pulse border border-emerald-700"></span>{{ presenciaResumen?.totalOnlineVisible || 0 }}</p></div>
            </div>

            <div class="wf-sidebar-scroll flex-1 flex flex-col min-h-0 bg-white shadow-inner">
            <div class="flex border-b border-slate-200 shrink-0">
              <button (click)="activeSidebarTab.set('calles')" [class.bg-slate-100]="activeSidebarTab() === 'calles'" [class.border-b-2]="activeSidebarTab() === 'calles'" [class.border-emerald-500]="activeSidebarTab() === 'calles'" class="flex-1 py-2 text-[9px] font-black uppercase text-slate-700 tracking-widest transition-all">CALLES</button>
              <button (click)="activeSidebarTab.set('ia')" [class.bg-slate-100]="activeSidebarTab() === 'ia'" [class.border-b-2]="activeSidebarTab() === 'ia'" [class.border-violet-500]="activeSidebarTab() === 'ia'" class="flex-1 py-2 text-[9px] font-black uppercase text-slate-700 tracking-widest transition-all text-violet-700 flex items-center justify-center gap-1">
                <span class="h-1.5 w-1.5 bg-violet-500 animate-pulse inline-block"></span> IA CORE
              </button>
            </div>

            @if (activeSidebarTab() === 'calles') {
              <div class="overflow-y-auto flex-1">
                <div class="wf-section-title">RESUMEN POR CALLE</div>
            @for (lane of laneSummary; track lane.departamento) {
              <button class="wf-lane-row" (click)="focusLane(lane.departamento)">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[10px] font-black text-slate-900 uppercase tracking-wide truncate">{{ lane.departamento }}</span>
                  <span class="text-[9px] font-mono font-black text-emerald-700 shrink-0">{{ lane.total }}</span>
                </div>
                <div class="mt-1 flex items-center gap-2 text-[8px] font-mono uppercase text-slate-500 flex-wrap">
                  <span>P {{ lane.pendientes }}</span> <span>R {{ lane.enRevision }}</span> <span>A {{ lane.aprobados }}</span>
                  <span>X {{ lane.rechazados }}</span> <span class="text-red-600">U {{ lane.urgentes }}</span> <span class="text-blue-700">ON {{ lane.colaboradores }}</span>
                </div>
              </button>
            } @empty {
              <div class="px-3 py-4 text-center text-[9px] font-mono uppercase text-slate-400">Sin datos de calles</div>
            }

            <div class="wf-section-title" style="margin-top: 4px;">TAREA SELECCIONADA</div>
            @if (selectedNode) {
              <div class="p-3 space-y-2">
                <div class="border-2 border-slate-900 bg-white px-2.5 py-2 shadow-[2px_2px_0_0_var(--theme-border-text-color)]">
                  <p class="text-[9px] font-mono font-black text-emerald-700">{{ selectedNode.codigo }}</p>
                  <p class="text-[10px] font-black text-slate-900 leading-tight mt-1">{{ selectedNode.titulo }}</p>
                  <p class="text-[9px] font-mono text-slate-500 mt-1">{{ selectedNode.departamento }} · {{ selectedNode.estado }}</p>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <button (click)="abrirDetalleSeleccionado()" class="border-2 border-slate-900 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 px-2 py-1.5 text-[9px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all hover:-translate-y-0.5 active:translate-y-[2px] active:shadow-none items-center justify-center flex">VER DETALLE</button>
                  <button (click)="enfocarNodoSeleccionado()" class="border-2 border-slate-900 bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-1.5 text-[9px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all hover:-translate-y-0.5 active:translate-y-[2px] active:shadow-none items-center justify-center flex">ENFOCAR</button>
                </div>
                @if (puedeEjecutarAccionesNodo()) {
                  <div class="grid grid-cols-2 gap-2">
                    @for (accion of transicionesDisponibles(); track accion.estado) {
                      <button (click)="cambiarEstadoSeleccionado(accion.estado)" [disabled]="loadingOperacion"
                        class="border-2 border-slate-900 px-2 py-1.5 text-[9px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all hover:-translate-y-0.5 active:translate-y-[2px] active:shadow-none disabled:opacity-60 disabled:cursor-not-allowed disabled:transform-none disabled:shadow-[2px_2px_0_0_var(--theme-border-text-color)] flex items-center justify-center text-center"
                        [ngClass]="accion.buttonClass">{{ accion.label }}</button>
                    } @empty {
                      <div class="col-span-2 text-[9px] font-mono uppercase text-slate-400 text-center py-2 bg-slate-50 border border-dashed border-slate-200">Sin transicion directa disponible</div>
                    }
                  </div>
                }
                @if (puedeRecomendarReasignacion()) {
                  <button (click)="cargarRecomendacionSeleccionada()" class="w-full border-2 border-slate-900 bg-amber-100 hover:bg-amber-200 text-amber-800 px-2 py-1.5 text-[9px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all hover:-translate-y-0.5 active:translate-y-[2px] active:shadow-none items-center justify-center flex text-center">RECOMENDACION DE COLA</button>
                  @if (loadingRecomendacion) { <p class="text-[9px] font-mono text-emerald-700 uppercase animate-pulse">Calculando recomendacion...</p> }
                  @if (errorRecomendacion) { <p class="text-[9px] font-mono text-red-600 bg-red-50 p-2 border border-red-200">{{ errorRecomendacion }}</p> }
                  @if (recomendacionSeleccionada) {
                    <div class="border border-slate-200 bg-slate-50 px-2 py-2 text-[9px] font-mono shadow-inner rounded-sm">
                      <p class="uppercase text-slate-500">Sugerido: <span class="font-black text-emerald-700 bg-emerald-50 px-1 py-0.5">{{ recomendacionSeleccionada.departamentoSugerido || 'SIN CAMBIO' }}</span></p>
                      <div class="mt-1.5 space-y-0.5 bg-white border border-slate-100 p-1.5 min-h-[40px]">
                        @for (item of colaPendienteResumen(); track item.departamento) {
                          <p class="text-slate-600 uppercase flex justify-between"><span>{{ item.departamento }}:</span> <span class="font-black text-slate-900">{{ item.cantidad }}</span></p>
                        } @empty {
                          <span class="text-slate-400">Cola vacía</span>
                        }
                      </div>
                      @if (puedeAplicarRecomendacion()) {
                        <button (click)="aplicarRecomendacionSeleccionada()" [disabled]="loadingOperacion"
                          class="mt-2 w-full border-2 border-slate-900 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 px-2 py-1.5 text-[9px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all hover:-translate-y-0.5 active:translate-y-[2px] active:shadow-none disabled:opacity-60 disabled:cursor-not-allowed disabled:transform-none disabled:shadow-[2px_2px_0_0_var(--theme-border-text-color)] flex items-center justify-center text-center">APLICAR SUGERENCIA</button>
                      }
                    </div>
                  }
                }
                @if (loadingOperacion) { <p class="text-[9px] font-mono text-emerald-700 uppercase">Procesando operacion...</p> }
                @if (operacionError) { <p class="text-[9px] font-mono text-red-600">{{ operacionError }}</p> }
                @if (operacionMensaje) { <p class="text-[9px] font-mono text-emerald-700 uppercase">{{ operacionMensaje }}</p> }
              </div>
            } @else {
              <div class="px-3 py-4 text-center text-[9px] font-mono uppercase text-slate-400">Click un nodo para acciones</div>
            }

            <div class="wf-section-title" style="margin-top: 4px;">USUARIOS ONLINE</div>
            @for (usuario of onlineUsersVisible(); track usuario.username) {
              <div class="px-3 py-2 border-b border-slate-100">
                <div class="flex items-center justify-between gap-2">
                  <p class="text-[10px] font-black text-slate-900 truncate">{{ usuario.nombreCompleto }}</p>
                  <span class="text-[8px] font-mono uppercase px-1 border border-slate-300 bg-slate-50 text-slate-600 shrink-0">{{ usuario.rol }}</span>
                </div>
                <p class="text-[9px] font-mono text-slate-500">{{ usuario.departamento }}</p>
              </div>
            } @empty {
              <div class="px-3 py-4 text-center text-[9px] font-mono uppercase text-slate-400">Sin colaboradores activos</div>
            }
            </div> <!-- End Calles div inner scroll -->
            } @else {
              <!-- IA CORE CHAT INTERFACE -->
              <div class="flex flex-col flex-1 h-full bg-slate-50 border-t border-slate-200">
                <div class="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
                  @for (msg of iaMessages(); track $index) {
                    <div class="border-2 border-slate-900 p-3 text-[10px] whitespace-pre-line font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)]"
                         [ngClass]="msg.isAi ? 'bg-white' : 'bg-slate-900 text-slate-100 ml-6'">
                      <span class="font-black tracking-widest uppercase mb-1.5 block" [ngClass]="msg.isAi ? 'text-violet-600' : 'text-blue-400'">
                        {{ msg.isAi ? 'IA >' : 'TÚ >' }}
                      </span>
                      {{ msg.text }}
                    </div>
                  }
                  @if (isIaLoading()) {
                    <div class="text-[9px] font-mono font-bold text-violet-600 animate-pulse uppercase text-right">Analizando...</div>
                  }
                </div>
                <!-- Chat Input Box -->
                <div class="border-t-2 border-slate-900 p-3 bg-white flex gap-2 shrink-0">
                  <input #iaInput (keyup.enter)="sendAiMessage(iaInput.value); iaInput.value=''" [disabled]="isIaLoading()" type="text" placeholder="Orden a IA Core..." class="flex-1 border-2 border-slate-900 px-2 py-2 text-[10px] font-mono font-bold outline-none focus:bg-slate-100 placeholder-slate-400 disabled:opacity-50">
                  <button (click)="sendAiMessage(iaInput.value); iaInput.value=''" [disabled]="isIaLoading()" class="bg-violet-600 text-white border-2 border-slate-900 px-4 font-black uppercase text-[10px] hover:bg-violet-700 shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all active:translate-y-[2px] active:translate-x-[2px] active:shadow-none disabled:opacity-75 disabled:shadow-none disabled:translate-x-[2px] disabled:translate-y-[2px]">ENVIAR</button>
                </div>
              </div>
            }
          </div>
        </aside>
      </div>
    </div>
  `
})
export class WorkflowMapComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('canvas', { static: true }) canvas!: ElementRef;
  @ViewChild('paperContainer', { static: true }) paperContainer!: ElementRef;

  private graph!: joint.dia.Graph;
  private paper!: joint.dia.Paper;

  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly workflowApi = inject(WorkflowDepartamentalService);
  private readonly workflowSupportService = inject(WorkflowSupportService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly iaService = inject(AsistenteIAService);

  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private laneFocusMap: Record<string, { x: number; y: number }> = {};
  private nodeFocusMap: Record<string, { x: number; y: number }> = {};
  private nodeDataMap: Record<string, NodeData> = {};

  zoomLevel = 100;
  loading = false;
  autoSync = true;

  errorMessage = '';
  lastSyncLabel = '';

  totalDepartamentos = 0;
  totalSolicitudes = 0;
  activeSidebarTab = signal<'calles' | 'ia'>('ia');

  iaMessages = signal<SideChatMessage[]>([
    { text: 'Sistema M-2 Operativo. ¿Qué necesitas evaluar?', isAi: true }
  ]);
  isIaLoading = signal(false);

  presenciaResumen: PresenciaResumen | null = null;
  laneSummary: LaneSummary[] = [];

  selectedNode: NodeData | null = null;
  recomendacionSeleccionada: ReasignacionRecomendacion | null = null;
  loadingRecomendacion = false;
  errorRecomendacion = '';
  loadingOperacion = false;
  operacionError = '';
  operacionMensaje = '';

  legendItems = [
    { label: 'PENDIENTE', class: 'border-amber-500 bg-amber-50' },
    { label: 'EN REVISION', class: 'border-blue-500 bg-blue-50' },
    { label: 'APROBADO', class: 'border-emerald-500 bg-emerald-50' },
    { label: 'RECHAZADO', class: 'border-red-500 bg-red-50' },
  ];

  private isPanning = false;
  private panStart = { x: 0, y: 0 };
  private originTranslate = { tx: 0, ty: 0 };

  sendAiMessage(text: string) {
    if (!text.trim() || this.isIaLoading()) return;
    
    this.iaMessages.update(m => [...m, { text: text.trim(), isAi: false }]);
    this.isIaLoading.set(true);

    const user = this.authService.currentUser()?.username || 'SYSTEM';

    this.iaService.enviarMensajeUsuario({ mensaje: text.trim(), usuarioId: user }).subscribe({
      next: (res) => {
        this.isIaLoading.set(false);
        const reply = res.datos?.respuesta || res.mensaje || 'Procesado.';
        this.iaMessages.update(m => [...m, { text: reply, isAi: true }]);
        this.syncNow(true); 
      },
      error: () => {
        this.isIaLoading.set(false);
        this.iaMessages.update(m => [...m, { text: 'Error de comunicación satelital.', isAi: true }]);
      }
    });
  }

  ngOnInit() {
    this.graph = new joint.dia.Graph({}, { cellNamespace: { ...joint.shapes, WorkflowNode } });
  }

  ngAfterViewInit() {
    const CustomNodeView = createWorkflowNodeView(
      this.appRef,
      this.injector,
      (data: NodeData) => this.seleccionarNodo(data)
    );

    this.paper = new joint.dia.Paper({
      el: this.canvas.nativeElement,
      model: this.graph,
      width: this.paperContainer.nativeElement.offsetWidth || 1600,
      height: 5000,
      gridSize: 10,
      drawGrid: { name: 'dot', args: { color: '#cbd5e1', thickness: 1 } },
      background: { color: '#f8fafc' },
      frozen: true,
      async: true,
      interactive: (cellView) => {
        if (cellView.model.isLink()) {
          return false;
        }
        return { elementMove: false, addLinkFromMagnet: false };
      },
      preventDefaultBlankAction: false,
      preventDefaultViewAction: false,
      cellViewNamespace: {
        ...joint.shapes,
        WorkflowNode,
        WorkflowNodeView: CustomNodeView
      }
    });

    this.paper.on('blank:pointerdown', () => {
      this.limpiarSeleccionNodo();
    });

    setTimeout(() => {
      this.syncNow();
      this.configureAutoSync();
    });
  }

  ngOnDestroy() {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }

    this.paper?.remove();
  }

  get scale() {
    return this.zoomLevel / 100;
  }

  syncNow(fromAutoRefresh = false) {
    const user = this.authService.currentUser();
    if (!user) {
      this.errorMessage = 'No hay sesion activa para cargar calles';
      return;
    }

    if (!fromAutoRefresh) {
      this.loading = true;
    }

    this.errorMessage = '';
    this.cdr.detectChanges();

    forkJoin({
      calles: this.workflowSupportService.obtenerDiagramaCalles(),
      presencia: this.workflowSupportService.obtenerResumenPresencia().pipe(catchError(() => of(null)))
    }).subscribe({
      next: ({ calles, presencia }) => {
        this.loading = false;
        this.presenciaResumen = presencia;

        this.construirSwimlanes(calles);
        this.actualizarResumenCalles(calles);

        if (this.selectedNode?.id) {
          const refreshed = this.nodeDataMap[this.selectedNode.id];
          if (refreshed) {
            this.selectedNode = refreshed;
          } else {
            this.limpiarSeleccionNodo();
          }
        }

        this.lastSyncLabel = this.formatearHora(new Date());
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.errorMessage = this.extraerMensajeError(err);
        this.cdr.detectChanges();
        console.error('Error cargando calles', err);
      }
    });
  }

  toggleAutoSync() {
    this.autoSync = !this.autoSync;
    this.configureAutoSync();

    if (this.autoSync) {
      this.syncNow(true);
    }
  }

  private configureAutoSync() {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }

    if (this.autoSync) {
      this.refreshTimer = setInterval(() => this.syncNow(true), 30000);
    }
  }

  onlineUsersVisible() {
    return (this.presenciaResumen?.usuariosOnline ?? []).slice(0, 12);
  }

  colaPendienteResumen(): Array<{ departamento: string; cantidad: number }> {
    if (!this.recomendacionSeleccionada?.colaPendiente) {
      return [];
    }

    return Object.entries(this.recomendacionSeleccionada.colaPendiente)
      .map(([departamento, cantidad]) => ({ departamento, cantidad }))
      .sort((a, b) => a.cantidad - b.cantidad || a.departamento.localeCompare(b.departamento));
  }

  puedeRecomendarReasignacion(): boolean {
    const rol = this.authService.currentUser()?.rol;
    return rol === 'ADMINISTRADOR' || rol === 'REVISOR';
  }

  puedeEjecutarAccionesNodo(): boolean {
    const rol = this.authService.currentUser()?.rol;
    return !!this.selectedNode?.id && (rol === 'ADMINISTRADOR' || rol === 'REVISOR');
  }

  transicionesDisponibles(): NodeTransitionAction[] {
    if (!this.selectedNode || !this.puedeEjecutarAccionesNodo()) {
      return [];
    }

    const estado = this.selectedNode.estado;
    if (estado === 'PENDIENTE') {
      return [{
        estado: 'EN_REVISION',
        label: 'PASAR A REVISION',
        buttonClass: 'bg-blue-100 hover:bg-blue-200 text-blue-800'
      }];
    }

    if (estado === 'EN_REVISION') {
      return [
        {
          estado: 'APROBADO',
          label: 'APROBAR',
          buttonClass: 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800'
        },
        {
          estado: 'RECHAZADO',
          label: 'RECHAZAR',
          buttonClass: 'bg-red-100 hover:bg-red-200 text-red-700'
        }
      ];
    }

    const rol = this.authService.currentUser()?.rol;
    if (rol === 'ADMINISTRADOR') {
      return [{
        estado: 'EN_REVISION',
        label: 'REABRIR REVISION',
        buttonClass: 'bg-amber-100 hover:bg-amber-200 text-amber-800'
      }];
    }

    return [];
  }

  puedeAplicarRecomendacion(): boolean {
    const sugerido = this.recomendacionSeleccionada?.departamentoSugerido;
    if (!sugerido || !this.selectedNode) {
      return false;
    }

    return this.normalizarTexto(sugerido) !== this.normalizarTexto(this.selectedNode.departamento)
      && this.puedeRecomendarReasignacion();
  }

  seleccionarNodo(data: NodeData) {
    this.selectedNode = data;
    this.errorRecomendacion = '';
    this.recomendacionSeleccionada = null;
    this.operacionError = '';
    this.operacionMensaje = '';
    this.cdr.detectChanges();
  }

  limpiarSeleccionNodo() {
    this.selectedNode = null;
    this.errorRecomendacion = '';
    this.recomendacionSeleccionada = null;
    this.loadingRecomendacion = false;
    this.loadingOperacion = false;
    this.operacionError = '';
    this.operacionMensaje = '';
    this.cdr.detectChanges();
  }

  enfocarNodoSeleccionado() {
    if (!this.selectedNode?.id) return;

    const focus = this.nodeFocusMap[this.selectedNode.id];
    if (!focus) return;

    const container = this.paperContainer.nativeElement as HTMLElement;
    const scale = this.scale;
    const tx = (container.offsetWidth / 2) - (focus.x * scale);
    const ty = (container.offsetHeight / 2) - (focus.y * scale);

    this.paper.translate(tx, ty);
  }

  abrirDetalleSeleccionado() {
    if (!this.selectedNode?.id) return;
    this.router.navigate(['/detalle', this.selectedNode.id]);
  }

  cargarRecomendacionSeleccionada() {
    if (!this.selectedNode?.id || !this.puedeRecomendarReasignacion()) return;

    this.loadingRecomendacion = true;
    this.errorRecomendacion = '';
    this.recomendacionSeleccionada = null;
    this.operacionMensaje = '';

    this.workflowSupportService.obtenerRecomendacionReasignacion(this.selectedNode.id).subscribe({
      next: (recomendacion) => {
        this.loadingRecomendacion = false;
        this.recomendacionSeleccionada = recomendacion;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loadingRecomendacion = false;
        this.errorRecomendacion = this.extraerMensajeError(err);
        this.cdr.detectChanges();
      }
    });
  }

  cambiarEstadoSeleccionado(nuevoEstado: CambiarEstadoRequest.NuevoEstadoEnum) {
    if (!this.selectedNode?.id || !this.puedeEjecutarAccionesNodo()) {
      return;
    }

    const payload: CambiarEstadoRequest = {
      nuevoEstado,
      comentario: `Actualizacion desde mapa de calles: ${this.selectedNode.estado} -> ${nuevoEstado}`
    };

    this.loadingOperacion = true;
    this.operacionError = '';
    this.operacionMensaje = '';

    this.workflowApi.cambiarEstado(this.selectedNode.id, payload).subscribe({
      next: () => {
        this.loadingOperacion = false;
        this.operacionMensaje = `Estado actualizado a ${nuevoEstado}`;
        this.syncNow(true);
      },
      error: (err) => {
        this.loadingOperacion = false;
        this.operacionError = this.extraerMensajeError(err);
        this.cdr.detectChanges();
      }
    });
  }

  aplicarRecomendacionSeleccionada() {
    if (!this.selectedNode?.id || !this.puedeAplicarRecomendacion()) {
      return;
    }

    const sugerido = this.recomendacionSeleccionada?.departamentoSugerido;
    if (!sugerido) {
      return;
    }

    const payload: ReasignarDepartamentoRequest = {
      nuevoDepartamento: sugerido,
      comentario: `Reasignacion sugerida desde mapa de calles hacia ${sugerido}`
    };

    this.loadingOperacion = true;
    this.operacionError = '';
    this.operacionMensaje = '';

    this.workflowApi.reasignarDepartamento(this.selectedNode.id, payload).subscribe({
      next: () => {
        this.loadingOperacion = false;
        this.operacionMensaje = `Solicitud reasignada a ${sugerido}`;
        this.syncNow(true);
      },
      error: (err) => {
        this.loadingOperacion = false;
        this.operacionError = this.extraerMensajeError(err);
        this.cdr.detectChanges();
      }
    });
  }

  zoomIn() {
    this.zoomLevel = Math.min(150, this.zoomLevel + 10);
    this.paper.scale(this.scale, this.scale);
  }

  zoomOut() {
    this.zoomLevel = Math.max(30, this.zoomLevel - 10);
    this.paper.scale(this.scale, this.scale);
  }

  resetZoom() {
    this.zoomLevel = 100;
    this.paper.scale(1, 1);
    this.paper.translate(0, 0);
  }

  fitAll() {
    const bbox = this.graph.getBBox();
    if (!bbox) return;

    const container = this.paperContainer.nativeElement as HTMLElement;
    const scaleX = (container.offsetWidth - 60) / bbox.width;
    const scaleY = (container.offsetHeight - 60) / bbox.height;
    const scale = Math.min(scaleX, scaleY, 1);

    this.zoomLevel = Math.round(scale * 100);
    this.paper.scale(scale, scale);
    this.paper.translate(30 - bbox.x * scale, 30 - bbox.y * scale);
  }

  onWheel(e: WheelEvent) {
    e.preventDefault();
    if (e.deltaY < 0) this.zoomIn(); else this.zoomOut();
  }

  onMouseDown(e: MouseEvent) {
    this.isPanning = true;
    this.panStart = { x: e.clientX, y: e.clientY };

    const t = this.paper.translate();
    this.originTranslate = { tx: t.tx, ty: t.ty };
    (this.paperContainer.nativeElement as HTMLElement).style.cursor = 'grabbing';
  }

  onMouseMove(e: MouseEvent) {
    if (!this.isPanning) return;

    const dx = e.clientX - this.panStart.x;
    const dy = e.clientY - this.panStart.y;
    this.paper.translate(this.originTranslate.tx + dx, this.originTranslate.ty + dy);
  }

  onMouseUp() {
    this.isPanning = false;
    (this.paperContainer.nativeElement as HTMLElement).style.cursor = 'grab';
  }

  focusLane(departamento: string) {
    const target = this.laneFocusMap[departamento];
    if (!target) return;

    const container = this.paperContainer.nativeElement as HTMLElement;
    const scale = this.scale;

    const tx = (container.offsetWidth / 2) - (target.x * scale);
    const ty = (container.offsetHeight / 2) - (target.y * scale);

    this.paper.translate(tx, ty);
  }

  private actualizarResumenCalles(callesData: Record<string, SolicitudResponse[]>) {
    const entries = Object.entries(callesData);

    this.totalDepartamentos = entries.length;
    this.totalSolicitudes = entries.reduce((acc, [, solicitudes]) => acc + solicitudes.length, 0);

    this.laneSummary = entries
      .map(([departamento, solicitudes]) => ({
        departamento,
        total: solicitudes.length,
        pendientes: this.contarEstado(solicitudes, 'PENDIENTE'),
        enRevision: this.contarEstado(solicitudes, 'EN_REVISION'),
        aprobados: this.contarEstado(solicitudes, 'APROBADO'),
        rechazados: this.contarEstado(solicitudes, 'RECHAZADO'),
        urgentes: solicitudes.filter((s) => (s.prioridad ?? '') === 'URGENTE').length,
        colaboradores: this.contarColaboradoresDepartamento(departamento)
      }))
      .sort((a, b) => b.total - a.total || a.departamento.localeCompare(b.departamento));
  }

  private contarEstado(solicitudes: SolicitudResponse[], estado: string): number {
    return solicitudes.filter((sol) => (sol.estado ?? '') === estado).length;
  }

  private contarColaboradoresDepartamento(departamento: string): number {
    const usuarios = this.presenciaResumen?.usuariosOnline ?? [];
    const deptoNormalizado = this.normalizarTexto(departamento);

    return usuarios.filter((u) => this.normalizarTexto(u.departamento) === deptoNormalizado).length;
  }

  private normalizarTexto(valor: string | undefined | null): string {
    return (valor ?? '').trim().toLowerCase();
  }

  construirSwimlanes(callesData: Record<string, SolicitudResponse[]>) {
    this.graph.clear();
    this.laneFocusMap = {};
    this.nodeFocusMap = {};
    this.nodeDataMap = {};

    const NODE_W = 240;
    const NODE_H = 110;
    const NODE_GAP = 30;
    const LANE_PADDING_LEFT = 180;
    const LANE_PADDING_V = 40;
    const LANE_HEIGHT = NODE_H + LANE_PADDING_V * 2;
    const LANE_HEADER_W = 160;

    const pools = Object.keys(callesData);
    let currentY = 50;

    for (const [idx, poolName] of pools.entries()) {
      const solicitudes = this.ordenarSolicitudes(callesData[poolName] ?? []);
      const laneColor = LANE_COLORS[idx % LANE_COLORS.length];

      const laneContentW = solicitudes.length > 0
        ? solicitudes.length * (NODE_W + NODE_GAP) - NODE_GAP
        : NODE_W;
      const laneW = LANE_PADDING_LEFT + laneContentW + 60;

      this.laneFocusMap[poolName] = {
        x: 40 + laneW / 2,
        y: currentY + LANE_HEIGHT / 2
      };

      const laneRect = new joint.shapes.standard.Rectangle();
      laneRect.position(40, currentY);
      laneRect.resize(laneW, LANE_HEIGHT);
      laneRect.attr({
        body: {
          fill: '#ffffff',
          stroke: 'var(--theme-border-text-color)',
          strokeWidth: 3,
          rx: 0,
          ry: 0
        },
        label: { text: '' }
      });
      laneRect.addTo(this.graph);

      const header = new joint.shapes.standard.Rectangle();
      header.position(40, currentY);
      header.resize(LANE_HEADER_W, LANE_HEIGHT);
      header.attr({
        body: {
          fill: laneColor,
          stroke: 'var(--theme-border-text-color)',
          strokeWidth: 3,
          rx: 0,
          ry: 0
        },
        label: {
          text: poolName.toUpperCase(),
          fill: '#ffffff',
          fontSize: 11,
          fontWeight: '900',
          fontFamily: 'monospace',
          letterSpacing: 1
        }
      });
      header.addTo(this.graph);

      let nodeX = 40 + LANE_HEADER_W + NODE_GAP;
      const nodeY = currentY + LANE_PADDING_V;

      solicitudes.forEach((sol, si) => {
        const nodeData: NodeData = {
          id: sol.id ?? '',
          codigo: sol.codigoSeguimiento ?? 'SIN-CODIGO',
          titulo: sol.titulo ?? 'Sin titulo',
          estado: sol.estado ?? 'PENDIENTE',
          prioridad: sol.prioridad ?? 'MEDIA',
          usuarioCreador: sol.usuarioCreador ?? 'sin-usuario',
          usuarioAsignado: sol.usuarioAsignado ?? null,
          departamento: poolName,
          estadoSla: sol.estadoSla ?? null,
          minutosRestantesSla: sol.minutosRestantesSla ?? null,
          fechaActualizacion: sol.fechaActualizacion ?? sol.fechaCreacion ?? null
        };

        const node = new WorkflowNode({
          position: { x: nodeX, y: nodeY },
          size: { width: NODE_W, height: NODE_H },
          data: nodeData
        });
        node.addTo(this.graph);

        if (nodeData.id) {
          this.nodeFocusMap[nodeData.id] = {
            x: nodeX + (NODE_W / 2),
            y: nodeY + (NODE_H / 2)
          };
          this.nodeDataMap[nodeData.id] = nodeData;
        }

        if (si > 0) {
          const prevX = nodeX - NODE_GAP - NODE_W;
          const link = new joint.shapes.standard.Link();
          link.source({ x: prevX + NODE_W, y: nodeY + NODE_H / 2 });
          link.target({ x: nodeX, y: nodeY + NODE_H / 2 });
          link.attr({
            line: {
              stroke: '#475569',
              strokeWidth: 2,
              strokeDasharray: '0',
              targetMarker: { type: 'path', d: 'M 8 -4 0 0 8 4 Z', fill: '#475569', stroke: 'none' }
            },
            wrapper: {
              stroke: 'transparent',
              fill: 'none',
              strokeWidth: 16
            },
            outline: {
              stroke: 'transparent',
              fill: 'none',
              strokeWidth: 0
            }
          });
          link.addTo(this.graph);
        }

        nodeX += NODE_W + NODE_GAP;
      });

      if (solicitudes.length === 0) {
        const placeholder = new joint.shapes.standard.Rectangle();
        placeholder.position(40 + LANE_HEADER_W + NODE_GAP, currentY + (LANE_HEIGHT - 40) / 2);
        placeholder.resize(200, 40);
        placeholder.attr({
          body: { fill: '#f1f5f9', stroke: '#cbd5e1', strokeWidth: 2, strokeDasharray: '6,3', rx: 0 },
          label: {
            text: 'SIN TAREAS',
            fill: '#94a3b8',
            fontSize: 10,
            fontWeight: '900',
            fontFamily: 'monospace',
            letterSpacing: 3
          }
        });
        placeholder.addTo(this.graph);
      }

      currentY += LANE_HEIGHT + 10;
    }

    this.paper.unfreeze();
    setTimeout(() => this.fitAll(), 100);
  }

  private ordenarSolicitudes(solicitudes: SolicitudResponse[]): SolicitudResponse[] {
    return [...solicitudes].sort((a, b) => {
      const prioridadA = PRIORIDAD_PESO[a.prioridad ?? 'MEDIA'] ?? 99;
      const prioridadB = PRIORIDAD_PESO[b.prioridad ?? 'MEDIA'] ?? 99;
      if (prioridadA !== prioridadB) {
        return prioridadA - prioridadB;
      }

      const fechaA = this.obtenerTimestamp(a);
      const fechaB = this.obtenerTimestamp(b);
      if (fechaA !== fechaB) {
        return fechaB - fechaA;
      }

      return (a.codigoSeguimiento ?? '').localeCompare(b.codigoSeguimiento ?? '');
    });
  }

  private obtenerTimestamp(solicitud: SolicitudResponse): number {
    const base = solicitud.fechaActualizacion ?? solicitud.fechaCreacion;
    if (!base) return 0;

    const time = Date.parse(base);
    return Number.isNaN(time) ? 0 : time;
  }

  private formatearHora(date: Date): string {
    return new Intl.DateTimeFormat('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(date);
  }

  private extraerMensajeError(error: any): string {
    if (error?.error?.mensaje && typeof error.error.mensaje === 'string') {
      return error.error.mensaje;
    }
    if (typeof error?.error === 'string' && error.error.trim()) {
      return error.error;
    }
    if (typeof error?.message === 'string' && error.message.trim()) {
      return error.message;
    }
    return 'No se pudo sincronizar el diagrama por calles';
  }
}
