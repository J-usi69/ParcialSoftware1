import {
  Component, ElementRef, OnInit, OnDestroy, ViewChild, inject,
  AfterViewInit, ApplicationRef, EnvironmentInjector, createComponent,
  ChangeDetectorRef, ViewEncapsulation,
  signal,
  computed
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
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
import { AiCopilotComponent } from '../../components/ai-copilot/ai-copilot.component';
import { CopilotEvent } from '../../components/ai-copilot/ai-copilot.types';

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
  private nodeClickSub: Subscription | { unsubscribe: () => void } | null = null;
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
  imports: [RouterLink, NgClass, AiCopilotComponent, FormsModule],
  styles: [`
    app-workflow-map {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
      width: 100%;
    }

    /* ── Root fills viewport below app header ── */
    /* Removed .wf-map-root to prevent overriding tailwind hidden classes */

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
    
    @media (orientation: landscape) and (max-width: 800px) {
      .wf-map-body {
        flex-direction: row;
        position: relative;
      }
    }

    /* ── Canvas fills remaining width/height ── */
    .wf-map-canvas {
      flex: 1;
      position: relative;
      overflow: hidden;
      background: #f8fafc;
      min-height: 40vh; /* Ensure canvas is usable on mobile */
    }

    /* ── Sidebar: bottom sheet on mobile, fixed width on desktop ── */
    .wf-map-sidebar {
      width: min(92vw, 360px);
      max-width: 92vw;
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      background: #fff;
      min-height: 0;
      z-index: 50;
      border-left: 2px solid var(--theme-border-text-color);
    }

    @media (orientation: landscape) and (max-width: 900px) {
      .wf-map-sidebar {
        width: min(56vw, 360px);
        max-width: 56vw;
      }
    }

    @media (min-width: 768px) {
      .wf-map-sidebar {
        width: clamp(340px, 32vw, 420px);
        max-width: 420px;
        position: relative !important;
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

    .wf-sidebar-tabs {
      align-items: stretch;
    }

    .wf-lane-search-header {
      top: 45px;
    }

    .wf-selected-content {
      display: block;
    }

    .wf-sidebar-tab {
      min-width: 0;
      white-space: normal;
      line-height: 1.2;
      overflow-wrap: anywhere;
    }

    .wf-lane-name {
      white-space: normal;
      overflow-wrap: anywhere;
      word-break: break-word;
      line-height: 1.2;
    }

    @media (max-width: 767px) {
      .wf-sidebar-tab {
        font-size: 9px;
        letter-spacing: 0.06em;
        padding-left: 0.25rem;
        padding-right: 0.25rem;
      }
    }

    @media (orientation: landscape) and (max-width: 900px) and (max-height: 520px) {
      .wf-sidebar-main-header {
        padding: 0.4rem 0.6rem !important;
      }

      .wf-kpi-strip {
        padding: 0.25rem 0.35rem !important;
      }

      .wf-kpi-strip .wf-kpi-label {
        font-size: 8px !important;
        letter-spacing: 0.04em;
      }

      .wf-kpi-strip .wf-kpi-value {
        font-size: 0.95rem !important;
        line-height: 1;
      }

      .wf-sidebar-tab {
        padding-top: 0.4rem !important;
        padding-bottom: 0.4rem !important;
      }

      .wf-selected-panel {
        position: static !important;
        top: auto !important;
        z-index: 1 !important;
        padding: 0.45rem !important;
        box-shadow: none !important;
        border-bottom-width: 1px !important;
      }

      .wf-selected-content {
        max-height: 34vh;
        overflow-y: auto;
        margin-top: 0.35rem;
        padding-right: 0.15rem;
      }

      .wf-lane-list-header {
        padding: 0.35rem 0.55rem !important;
      }

      .wf-lane-search-header {
        padding: 0.35rem 0.55rem !important;
        top: 31px !important;
      }

      .wf-lane-search-header input {
        font-size: 9px !important;
        padding-top: 0.25rem !important;
        padding-bottom: 0.25rem !important;
      }

      .wf-lane-search-header .wf-lane-search-icon {
        top: 0.4rem !important;
      }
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
    <!-- ═══ MOBILE PORTRAIT BLOCKER ═══ -->
    <!-- Visible only on small screens AND portrait orientation -->
    <div class="flex flex-col items-center justify-center flex-1 p-6 bg-white text-center gap-6 md:hidden landscape:hidden">
      <div class="w-16 h-16 border-2 border-slate-900 bg-slate-900 flex items-center justify-center shadow-[4px_4px_0_0_var(--theme-primary-color)] animate-pulse">
        <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#34d399" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"></rect><line x1="12" y1="18" x2="12.01" y2="18"></line></svg>
      </div>
      <div class="flex flex-col gap-2">
        <h2 class="text-sm font-black uppercase tracking-widest text-slate-900">GIRA TU DISPOSITIVO</h2>
        <p class="text-[11px] font-mono text-slate-500 leading-relaxed max-w-xs mx-auto">
          [SISTEMA] El diagrama de calles requiere más espacio horizontal. <br><br><strong>Por favor, pon tu móvil en posición horizontal (landscape)</strong> o accede desde un computador para una mejor experiencia.
        </p>
      </div>
      <a routerLink="/" class="border-2 border-slate-900 bg-emerald-500 px-5 py-2.5 font-mono text-xs font-black uppercase text-slate-900 hover:bg-slate-900 hover:text-white transition-all shadow-[3px_3px_0_0_var(--theme-border-text-color)] mt-4">
        ← VOLVER AL DASHBOARD
      </a>
    </div>

    <!-- ═══ MAIN CONTENT ═══ -->
    <!-- Hidden on portrait small screens, visible on landscape and md+ -->
    <div class="hidden md:flex landscape:flex flex-col flex-1 min-h-0 overflow-hidden bg-[#f8fafc]">

      <!-- Toolbar -->
      <div class="wf-map-toolbar">
        <div class="flex items-center gap-3 mr-auto flex-wrap">
          <div class="h-5 w-5 bg-emerald-500 border-2 border-slate-900 shadow-[2px_2px_0_0_var(--theme-border-text-color)] transform transition-transform hover:rotate-12"></div>
          <h2 class="text-sm font-black uppercase tracking-widest text-slate-900">DIAGRAMA_CALLES</h2>
          <span class="hidden md:inline-block text-[10px] font-mono font-bold bg-emerald-50 border border-emerald-500 text-emerald-700 px-2 py-0.5 uppercase rounded-sm">JOINT.JS CORE</span>
          @if (lastSyncLabel) {
            <span class="text-[10px] font-mono font-bold text-slate-500 uppercase bg-white border border-slate-200 px-1.5 py-0.5 shadow-sm">Sync {{ lastSyncLabel }}</span>
          }
        </div>

        <div class="flex items-center gap-2 flex-wrap">
          <button (click)="syncNow()" class="border-2 border-slate-900 bg-emerald-400 hover:bg-emerald-500 px-2 md:px-3 py-1 md:py-1.5 text-[9px] md:text-[10px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all active:translate-y-[2px] active:shadow-none hover:-translate-y-0.5">
            SYNC
          </button>
          
          <button (click)="showMobileSidebar.set(!showMobileSidebar())" class="md:hidden border-2 border-slate-900 bg-violet-400 hover:bg-violet-500 text-slate-900 px-2 py-1 text-[9px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all active:translate-y-[2px] active:shadow-none hover:-translate-y-0.5 ml-1">
            {{ showMobileSidebar() ? 'OCULTAR PANEL' : 'MOSTRAR PANEL' }}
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

        <aside class="wf-map-sidebar bg-white shadow-[-8px_0_15px_rgba(0,0,0,0.1)] md:shadow-none"
               [ngClass]="showMobileSidebar() ? 'flex absolute md:relative right-0 top-0 bottom-0 h-full' : 'hidden md:flex'">
          <!-- Main Header -->
          <div class="wf-sidebar-main-header px-4 py-3 border-b-2 border-slate-900 bg-slate-900 flex items-center justify-between shrink-0">
            <span class="text-[12px] font-mono font-black uppercase tracking-widest text-emerald-400">PANEL DE CONTROL</span>
          </div>

          <!-- Compact KPIs -->
          <div class="wf-kpi-strip flex items-center justify-around border-b-2 border-slate-900 bg-white px-2 py-2 shrink-0">
            <div class="text-center flex flex-col items-center">
              <span class="wf-kpi-label text-[9px] font-mono font-black uppercase text-slate-500">DEPTOS</span>
              <span class="wf-kpi-value text-lg font-black text-slate-900 leading-none">{{ totalDepartamentos }}</span>
            </div>
            <div class="text-center flex flex-col items-center">
              <span class="wf-kpi-label text-[9px] font-mono font-black uppercase text-slate-500">TAREAS</span>
              <span class="wf-kpi-value text-lg font-black text-slate-900 leading-none">{{ totalSolicitudes }}</span>
            </div>
            <div class="text-center flex flex-col items-center">
              <span class="wf-kpi-label text-[9px] font-mono font-black uppercase text-slate-500">ONLINE</span>
              <div class="flex items-center gap-1">
                <span class="w-2 h-2 bg-emerald-500 rounded-full animate-pulse border border-slate-900"></span>
                <span class="wf-kpi-value text-lg font-black text-emerald-600 leading-none">{{ presenciaResumen?.totalOnlineVisible || 0 }}</span>
              </div>
            </div>
          </div>

          <!-- Tabs -->
          <div class="wf-sidebar-tabs flex border-b-2 border-slate-900 shrink-0 bg-slate-100">
            <button (click)="activeSidebarTab.set('ia')" [class.bg-white]="activeSidebarTab() === 'ia'" [class.border-b-2]="activeSidebarTab() === 'ia'" [class.border-violet-500]="activeSidebarTab() === 'ia'" class="wf-sidebar-tab flex-1 min-w-0 py-2.5 text-[10px] font-black uppercase text-slate-700 tracking-[0.08em] transition-all text-violet-700 flex items-center justify-center gap-1 hover:bg-slate-50 text-center">
              <span class="h-1.5 w-1.5 bg-violet-500 animate-pulse inline-block shadow-[1px_1px_0_0_#4c1d95]"></span> IA CORE
            </button>
            <button (click)="activeSidebarTab.set('calles')" [class.bg-white]="activeSidebarTab() === 'calles'" [class.border-b-2]="activeSidebarTab() === 'calles'" [class.border-emerald-500]="activeSidebarTab() === 'calles'" class="wf-sidebar-tab flex-1 min-w-0 py-2.5 text-[10px] font-black uppercase text-slate-700 tracking-[0.08em] transition-all hover:bg-slate-50 text-center">
              <span class="hidden sm:inline">CALLES Y FLUJOS</span>
              <span class="sm:hidden">CALLES / FLUJOS</span>
            </button>
          </div>

          <!-- Content Area -->
          <div class="flex-1 flex flex-col min-h-0 bg-slate-50 relative">
            @if (activeSidebarTab() === 'calles') {
              <div class="flex flex-col flex-1 min-h-0 overflow-y-auto">
                
                <!-- TAREA SELECCIONADA -->
                @if (selectedNode) {
                  <div class="wf-selected-panel border-b-2 border-slate-900 bg-white p-3 shrink-0 shadow-[0_4px_0_0_var(--theme-border-text-color)] z-10 sticky top-0 relative">
                    <div class="absolute -left-2 top-4 w-4 h-4 bg-emerald-500 border-2 border-slate-900 shadow-[2px_2px_0_0_#0f172a] transform -rotate-45"></div>

                    <div class="flex items-center justify-between gap-2">
                      <p class="text-[9px] font-mono font-black uppercase tracking-widest text-slate-500 mb-1">TAREA SELECCIONADA</p>
                      <button
                        type="button"
                        (click)="selectedNodePanelOpen.set(!selectedNodePanelOpen())"
                        class="md:hidden border border-slate-900 bg-slate-100 px-2 py-0.5 text-[8px] font-black uppercase tracking-wider text-slate-700"
                      >
                        {{ selectedNodePanelOpen() ? 'OCULTAR' : 'MOSTRAR' }}
                      </button>
                    </div>

                    <div class="wf-selected-content" [ngClass]="selectedNodePanelOpen() ? 'block' : 'hidden md:block'">
                    <div class="border-2 border-slate-900 bg-white p-2 shadow-[2px_2px_0_0_var(--theme-border-text-color)] mb-2 relative overflow-hidden">
                      <div class="absolute right-0 top-0 h-full w-1 bg-emerald-500"></div>
                      <div class="flex justify-between items-start gap-2">
                        <p class="text-[10px] font-mono font-black text-emerald-700">{{ selectedNode.codigo }}</p>
                        <span class="text-[8px] font-mono uppercase px-1 border border-slate-900 bg-slate-100 font-bold shrink-0">{{ selectedNode.estado }}</span>
                      </div>
                      <p class="text-[12px] font-black text-slate-900 leading-tight mt-1">{{ selectedNode.titulo }}</p>
                      <p class="text-[9px] font-mono text-slate-500 mt-1 truncate">DEPTO: {{ selectedNode.departamento }}</p>
                    </div>

                    <div class="grid grid-cols-2 gap-2 mb-2">
                      <button (click)="abrirDetalleSeleccionado()" class="border-2 border-slate-900 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 px-2 py-1.5 text-[9px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all hover:-translate-y-0.5 active:translate-y-[2px] active:shadow-none flex items-center justify-center">VER DETALLE</button>
                      <button (click)="enfocarNodoSeleccionado()" class="border-2 border-slate-900 bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-1.5 text-[9px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all hover:-translate-y-0.5 active:translate-y-[2px] active:shadow-none flex items-center justify-center">ENFOCAR TAREA</button>
                    </div>

                    @if (puedeEjecutarAccionesNodo()) {
                      <div class="grid grid-cols-2 gap-2 mb-2">
                        @for (accion of transicionesDisponibles(); track accion.estado) {
                          <button (click)="cambiarEstadoSeleccionado(accion.estado)" [disabled]="loadingOperacion"
                            class="border-2 border-slate-900 px-2 py-1.5 text-[9px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all hover:-translate-y-0.5 active:translate-y-[2px] active:shadow-none disabled:opacity-60 disabled:cursor-not-allowed disabled:transform-none disabled:shadow-[2px_2px_0_0_var(--theme-border-text-color)] flex items-center justify-center text-center"
                            [ngClass]="accion.buttonClass">{{ accion.label }}</button>
                        } @empty {
                          <div class="col-span-2 text-[9px] font-mono uppercase text-slate-400 text-center py-2 bg-slate-50 border border-dashed border-slate-200">Sin transición directa</div>
                        }
                      </div>
                    }

                    @if (puedeRecomendarReasignacion()) {
                      <button (click)="cargarRecomendacionSeleccionada()" class="w-full border-2 border-slate-900 bg-amber-100 hover:bg-amber-200 text-amber-800 px-2 py-1.5 text-[9px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all hover:-translate-y-0.5 active:translate-y-[2px] active:shadow-none items-center justify-center flex mb-2">OBTENER RECOMENDACIÓN IA</button>
                      @if (loadingRecomendacion) { <p class="text-[9px] font-mono text-emerald-700 uppercase animate-pulse mb-2">Analizando cargas...</p> }
                      @if (errorRecomendacion) { <p class="text-[9px] font-mono text-red-600 bg-red-50 p-2 border-2 border-red-200 mb-2">{{ errorRecomendacion }}</p> }
                      @if (recomendacionSeleccionada) {
                        <div class="border-2 border-slate-900 bg-white p-2 mb-2 shadow-[2px_2px_0_0_var(--theme-border-text-color)]">
                          <p class="text-[9px] font-mono uppercase text-slate-500 mb-1">DESTINO SUGERIDO:</p>
                          <p class="font-black text-emerald-700 bg-emerald-50 px-2 py-1 border-2 border-emerald-500 mb-2">{{ recomendacionSeleccionada.departamentoSugerido || 'SIN CAMBIO REQUERIDO' }}</p>
                          
                          @if (puedeAplicarRecomendacion()) {
                            <button (click)="aplicarRecomendacionSeleccionada()" [disabled]="loadingOperacion"
                              class="w-full border-2 border-slate-900 bg-emerald-500 text-white px-2 py-1.5 text-[10px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] hover:bg-emerald-600 transition-all hover:-translate-y-0.5 active:translate-y-[2px] active:shadow-none disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center">APLICAR SUGERENCIA</button>
                          }
                        </div>
                      }
                    }

                    @if (loadingOperacion) { <p class="text-[9px] font-mono text-emerald-700 uppercase">Ejecutando...</p> }
                    @if (operacionError) { <p class="text-[9px] font-mono text-red-600">{{ operacionError }}</p> }
                    @if (operacionMensaje) { <p class="text-[9px] font-mono text-emerald-700 uppercase">{{ operacionMensaje }}</p> }
                    </div>
                  </div>
                }

                <!-- RESUMEN POR CALLE (LISTA) -->
                <div class="wf-lane-list-header p-3 shrink-0 border-b border-slate-200 bg-slate-100 flex items-center justify-between sticky top-0 z-0 shadow-sm">
                  <span class="text-[10px] font-mono font-black uppercase tracking-widest text-slate-700">LISTADO DE CALLES</span>
                </div>
                
                <div class="wf-lane-search-header px-3 py-2 border-b-2 border-slate-900 bg-white shrink-0 sticky top-[45px] z-0 shadow-sm">
                  <div class="relative">
                    <input type="text" [ngModel]="laneSearchQuery()" (ngModelChange)="laneSearchQuery.set($event)" placeholder="Buscar departamento..." class="w-full border-2 border-slate-900 bg-slate-50 px-3 py-1.5 text-[10px] font-mono font-bold outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500 transition-all placeholder:text-slate-400">
                    <span class="wf-lane-search-icon absolute right-2 top-1.5 text-[10px]">🔍</span>
                  </div>
                </div>

                <div class="flex-1 overflow-y-auto bg-slate-50">
                  @for (lane of filteredLanes(); track lane.departamento) {
                    <button class="w-full text-left px-4 py-3 border-b border-slate-200 hover:bg-white transition-colors group focus:bg-emerald-50 focus:outline-none" (click)="focusLane(lane.departamento)">
                      <div class="flex items-start justify-between gap-2 mb-1.5">
                        <span class="wf-lane-name text-[10px] font-black text-slate-900 uppercase tracking-wide text-left group-hover:text-emerald-700 transition-colors">{{ lane.departamento }}</span>
                        <span class="text-[10px] font-mono font-black bg-slate-900 text-white px-1.5 py-0.5 shrink-0">{{ lane.total }}</span>
                      </div>
                      <div class="flex items-center gap-2 text-[8px] font-mono uppercase text-slate-500 flex-wrap">
                        <span title="Pendientes" class="flex items-center gap-0.5"><div class="w-1.5 h-1.5 bg-amber-500 border border-slate-900"></div> {{ lane.pendientes }}</span>
                        <span title="En Revisión" class="flex items-center gap-0.5"><div class="w-1.5 h-1.5 bg-blue-500 border border-slate-900"></div> {{ lane.enRevision }}</span>
                        <span title="Aprobados" class="flex items-center gap-0.5"><div class="w-1.5 h-1.5 bg-emerald-500 border border-slate-900"></div> {{ lane.aprobados }}</span>
                        @if (lane.urgentes > 0) {
                          <span title="Urgentes" class="text-red-600 font-bold ml-1">URG: {{ lane.urgentes }}</span>
                        }
                      </div>
                    </button>
                  } @empty {
                    <div class="px-4 py-8 text-center flex flex-col items-center">
                      <div class="w-8 h-8 bg-slate-200 border-2 border-slate-400 mb-2"></div>
                      <p class="text-[10px] font-mono font-black uppercase text-slate-400">No hay calles que coincidan</p>
                    </div>
                  }
                </div>
              </div>
            } @else {
              <!-- AI COPILOT PANEL -->
              <div class="flex-1 overflow-hidden relative">
                <app-ai-copilot
                  [callesData]="callesDataSnapshot()"
                  [presencia]="presenciaResumen"
                  (copilotEvent)="onCopilotEvent($event)">
                </app-ai-copilot>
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

  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private laneFocusMap: Record<string, { x: number; y: number }> = {};
  private nodeFocusMap: Record<string, { x: number; y: number }> = {};
  private nodeDataMap: Record<string, NodeData> = {};

  showMobileSidebar = signal(false);
  zoomLevel = 100;
  loading = false;
  autoSync = true;

  errorMessage = '';
  lastSyncLabel = '';

  totalDepartamentos = 0;
  totalSolicitudes = 0;
  activeSidebarTab = signal<'calles' | 'ia'>('ia');

  /** Snapshot of calles data to feed into the AI Copilot component */
  callesDataSnapshot = signal<Record<string, SolicitudResponse[]>>({});

  presenciaResumen: PresenciaResumen | null = null;
  laneSummary = signal<LaneSummary[]>([]);
  laneSearchQuery = signal('');
  filteredLanes = computed(() => {
    const q = this.laneSearchQuery().toLowerCase();
    return this.laneSummary().filter(l => l.departamento.toLowerCase().includes(q));
  });

  selectedNode: NodeData | null = null;
  selectedNodePanelOpen = signal(true);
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

  /** Handle events from the AI Copilot panel */
  onCopilotEvent(event: CopilotEvent) {
    switch (event.type) {
      case 'focus_lane':
        this.focusLane(event.payload);
        break;
      case 'focus_node':
        if (event.payload && this.nodeFocusMap[event.payload]) {
          this.selectedNode = this.nodeDataMap[event.payload] ?? null;
          this.enfocarNodoSeleccionado();
        }
        break;
      case 'refresh':
        this.syncNow(true);
        break;
      case 'navigate':
        if (event.payload) {
          this.router.navigate(event.payload);
        }
        break;
    }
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

        this.callesDataSnapshot.set(calles);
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

  private esLandscapeCompacto(): boolean {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return false;
    }

    return window.matchMedia('(orientation: landscape) and (max-width: 900px) and (max-height: 520px)').matches;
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
    this.selectedNodePanelOpen.set(!this.esLandscapeCompacto());
    this.errorRecomendacion = '';
    this.recomendacionSeleccionada = null;
    this.operacionError = '';
    this.operacionMensaje = '';
    this.showMobileSidebar.set(true); // Auto-open sidebar when selecting a node
    this.cdr.detectChanges();
  }

  limpiarSeleccionNodo() {
    this.selectedNode = null;
    this.selectedNodePanelOpen.set(true);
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

    this.laneSummary.set(entries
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
      .sort((a, b) => b.total - a.total || a.departamento.localeCompare(b.departamento))
    );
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
