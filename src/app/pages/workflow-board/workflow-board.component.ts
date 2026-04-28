import {
  Component, ViewEncapsulation, ChangeDetectionStrategy,
  inject, signal, viewChild, OnInit
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { IPoint } from '@foblex/2d';
import {
  FCanvasComponent, FFlowModule,
  FCreateConnectionEvent, FCreateNodeEvent
} from '@foblex/flow';
import { LucideAngularModule } from 'lucide-angular';

import { BoardStateService } from './services/board-state.service';
import { BoardPaletteComponent } from './components/board-palette/board-palette.component';
import { BoardNodeComponent } from './components/board-node/board-node.component';
import { BoardInspectorComponent } from './components/board-inspector/board-inspector.component';
import { AdminDepartamentosService, Departamento } from '../../admin/admin-departamentos.service';
import { PaletteItem, LANE_COLORS } from './models/board.models';
import { WorkflowDepartamentalService } from '../../api/api/workflowDepartamental.service';

/**
 * Full-page workflow whiteboard built on Foblex Flow.
 */
@Component({
  selector: 'app-workflow-board',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [
    RouterLink,
    FFlowModule,
    BoardPaletteComponent,
    BoardNodeComponent,
    BoardInspectorComponent,
    LucideAngularModule
  ],
  providers: [BoardStateService],
  styleUrl: './workflow-board.component.css',
  host: { class: 'board-host' },
  template: `
    <!-- ── Toolbar ── -->
    <div class="wf-map-toolbar flex items-center gap-3 px-4 py-2 border-b-2 border-slate-900 bg-white z-10 flex-shrink-0 justify-between flex-wrap">
      <div class="flex items-center gap-3 mr-auto flex-wrap">
        <div class="h-5 w-5 bg-emerald-500 border-2 border-slate-900 shadow-[2px_2px_0_0_var(--theme-border-text-color)] transform transition-transform hover:rotate-12"></div>
        <h2 class="text-sm font-black uppercase tracking-widest text-slate-900">WORKFLOW_BOARD</h2>
        <span class="hidden md:inline-block text-[10px] font-mono font-bold bg-emerald-50 border border-emerald-500 text-emerald-700 px-2 py-0.5 uppercase rounded-sm">FOBLEX FLOW</span>
      </div>

      <div class="flex items-center gap-2 flex-wrap">
        <button (click)="zoomFit()" class="border-2 border-slate-900 bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 md:px-3 py-1 md:py-1.5 text-[9px] md:text-[10px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all active:translate-y-[2px] active:shadow-none hover:-translate-y-0.5 flex items-center gap-1.5">
          <lucide-icon name="maximize" [size]="14" [strokeWidth]="2.5"></lucide-icon> AJUSTAR
        </button>
        <button (click)="loadRealWorkflows()" class="border-2 border-slate-900 bg-amber-300 hover:bg-amber-400 text-slate-900 px-2 md:px-3 py-1 md:py-1.5 text-[9px] md:text-[10px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all active:translate-y-[2px] active:shadow-none hover:-translate-y-0.5 flex items-center gap-1.5 ml-1">
          <lucide-icon name="cloud-download" [size]="14" [strokeWidth]="2.5"></lucide-icon> CARGAR SOLICITUDES
        </button>
        <button (click)="clearAll()" class="border-2 border-slate-900 bg-red-400 hover:bg-red-500 text-slate-900 px-2 md:px-3 py-1 md:py-1.5 text-[9px] md:text-[10px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all active:translate-y-[2px] active:shadow-none hover:-translate-y-0.5 flex items-center gap-1.5 ml-1">
          <lucide-icon name="trash-2" [size]="14" [strokeWidth]="2.5"></lucide-icon> LIMPIAR
        </button>
        <a routerLink="/" class="border-2 border-slate-900 bg-emerald-400 hover:bg-emerald-500 text-slate-900 px-2 md:px-3 py-1 md:py-1.5 text-[9px] md:text-[10px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-all active:translate-y-[2px] active:shadow-none hover:-translate-y-0.5 flex items-center gap-1.5 ml-1">
          <lucide-icon name="arrow-left" [size]="14" [strokeWidth]="2.5"></lucide-icon> INICIO
        </a>
      </div>
    </div>

    <!-- ── Main Layout ── -->
    <div class="board-layout">
      <!-- Left sidebar: palette + lanes -->
      <div class="board-sidebar">
        <app-board-palette></app-board-palette>

        <!-- Department lanes -->
        <div class="board-lanes-section">
          <div class="board-lanes-section__header">
            <lucide-icon name="columns" [size]="16" class="board-lanes-section__icon"></lucide-icon>
            <span class="board-lanes-section__title">Calles</span>
          </div>
          <div class="board-lanes-section__list">
            @for (dept of departamentos(); track dept.id; let i = $index) {
              <div class="board-lanes-section__item"
                   [class.board-lanes-section__item--active]="isLaneActive(dept.id)"
                   (click)="toggleLane(dept)">
                <span class="board-lanes-section__dot"
                      [style.background]="getLaneColor(i)"></span>
                <span class="board-lanes-section__name">{{ dept.nombre }}</span>
                @if (isLaneActive(dept.id)) {
                  <lucide-icon name="check-circle" [size]="14" class="board-lanes-section__check"></lucide-icon>
                }
              </div>
            } @empty {
              <div class="p-3 text-center text-xs text-slate-400">
                Cargando departamentos...
              </div>
            }
          </div>
        </div>
      </div>

      <!-- Canvas -->
      <div class="board-canvas-wrapper">
        <f-flow fDraggable
                (fLoaded)="onFlowLoaded()"
                (fCreateConnection)="onCreateConnection($event)"
                (fCreateNode)="onCreateNode($event)">
          <f-canvas fZoom [fZoomMinimum]="0.15" [fZoomMaximum]="3">
            <f-background></f-background>
            <f-minimap></f-minimap>
            <f-connection-for-create fType="segment" [fRadius]="8"></f-connection-for-create>
            <f-snap-connection></f-snap-connection>

            <!-- SVG Arrow Marker Definition -->
            <svg class="f-connection-marker-defs" style="position:absolute;width:0;height:0;">
              <defs>
                <marker id="board-arrow" markerWidth="10" markerHeight="10"
                        refX="9" refY="5" orient="auto" markerUnits="strokeWidth">
                  <path d="M0,1 L9,5 L0,9" fill="none" stroke="#475569" stroke-width="1.5"/>
                </marker>
                <marker id="board-arrow-hover" markerWidth="10" markerHeight="10"
                        refX="9" refY="5" orient="auto" markerUnits="strokeWidth">
                  <path d="M0,1 L9,5 L0,9" fill="none" stroke="#0d9488" stroke-width="1.5"/>
                </marker>
              </defs>
            </svg>

            <!-- Swim Lanes -->
            @for (lane of state.lanes(); track lane.id) {
              <div fGroup
                   fDragHandle
                   [fGroupId]="lane.id"
                   [fGroupPosition]="lane.position"
                   [fGroupSize]="lane.size"
                   [fAutoExpandOnChildHit]="true"
                   [fAutoSizeToFitChildren]="false"
                   [fIncludePadding]="true"
                   (fGroupPositionChange)="onLanePositionChange(lane.id, $event)"
                   class="board-lane"
                   [style.--lane-color]="lane.color">
                <div class="board-lane__header">
                  <span class="board-lane__color-bar" [style.background]="lane.color"></span>
                  <span class="board-lane__name">{{ lane.departmentName }}</span>
                  <button class="board-lane__remove" (click)="removeLane(lane.id); $event.stopPropagation()" title="Eliminar calle">
                    <lucide-icon name="x" [size]="14"></lucide-icon>
                  </button>
                </div>
              </div>
            }

            <!-- Nodes -->
            @for (node of state.nodes(); track node.id) {
              <div fNode
                   fDragHandle
                   [fNodeId]="node.id"
                   [fNodePosition]="node.position"
                   [fNodeParentId]="node.parentLaneId"
                   (fNodePositionChange)="onNodePositionChange(node.id, $event)"
                   (click)="state.selectNode(node.id)">
                <div fNodeInput
                     fInputConnectableSide="left"
                     [fInputId]="node.id + '-in'"
                     class="board-connector board-connector--input">
                </div>
                <app-board-node
                  [node]="node"
                  [selected]="state.selectedNodeId() === node.id">
                </app-board-node>
                <div fNodeOutput
                     fOutputConnectableSide="right"
                     [fOutputId]="node.id + '-out'"
                     class="board-connector board-connector--output">
                </div>
              </div>
            }

            <!-- Connections -->
            @for (conn of state.connections(); track conn.id) {
              <f-connection
                [fReassignDisabled]="true"
                fType="segment"
                [fRadius]="8"
                [fOutputId]="conn.sourceOutputId"
                [fInputId]="conn.targetInputId">
              </f-connection>
            }
          </f-canvas>
        </f-flow>
      </div>

      <!-- Right sidebar: inspector -->
      <div class="board-inspector-panel">
        <app-board-inspector></app-board-inspector>
      </div>
    </div>
  `,
})
export class WorkflowBoardComponent implements OnInit {
  private readonly canvas = viewChild(FCanvasComponent);
  private readonly departamentosSvc = inject(AdminDepartamentosService);
  private readonly workflowSvc = inject(WorkflowDepartamentalService);

  readonly state = inject(BoardStateService);
  readonly departamentos = signal<Departamento[]>([]);
  readonly activeLaneIds = signal<Set<string>>(new Set());

  ngOnInit(): void {
    this.departamentosSvc.listarDepartamentos().subscribe({
      next: (list) => this.departamentos.set(list.filter(d => d.activo)),
      error: () => {},
    });
  }

  // ── Flow callbacks ────────────────────────────────────────────────────

  onFlowLoaded(): void {
    this.canvas()?.resetScaleAndCenter(false);
  }

  onCreateConnection(event: FCreateConnectionEvent): void {
    if (!event.fInputId) return;
    this.state.addConnection(event.fOutputId, event.fInputId);
  }

  onCreateNode(event: FCreateNodeEvent): void {
    const item = event.data as PaletteItem | undefined;
    if (!item) return;
    const pos: IPoint = event.dropPosition ?? { x: event.externalItemRect.x, y: event.externalItemRect.y };
    this.state.addNode(item.type, item.label, event.targetContainerId ?? null, pos);
  }

  // ── Lane management ───────────────────────────────────────────────────

  toggleLane(dept: Departamento): void {
    const existing = this.state.lanes().find(l => l.departmentId === dept.id);
    if (existing) {
      this.state.removeLane(existing.id);
      this.activeLaneIds.update(s => { const n = new Set(s); n.delete(dept.id); return n; });
    } else {
      this.state.addLane(dept.id, dept.nombre);
      this.activeLaneIds.update(s => new Set(s).add(dept.id));
    }
  }

  isLaneActive(deptId: string): boolean {
    return this.state.lanes().some(l => l.departmentId === deptId);
  }

  getLaneColor(index: number): string {
    return LANE_COLORS[index % LANE_COLORS.length];
  }

  removeLane(laneId: string): void {
    const lane = this.state.lanes().find(l => l.id === laneId);
    if (lane) {
      this.activeLaneIds.update(s => { const n = new Set(s); n.delete(lane.departmentId); return n; });
    }
    this.state.removeLane(laneId);
  }

  onLanePositionChange(laneId: string, point: IPoint): void {
    this.state.updateLanePosition(laneId, point);
  }

  onNodePositionChange(nodeId: string, point: IPoint): void {
    this.state.updateNodePosition(nodeId, point);
  }

  // ── Canvas controls ───────────────────────────────────────────────────

  zoomFit(): void {
    this.canvas()?.resetScaleAndCenter(true);
  }

  clearAll(): void {
    if (!confirm('¿Limpiar todo el tablero?')) return;
    this.state.clear();
    this.activeLaneIds.set(new Set());
  }

  loadRealWorkflows(): void {
    if (!confirm('Esto reemplazará el tablero actual con las solicitudes reales. ¿Continuar?')) return;
    this.workflowSvc.listarTodas().subscribe({
      next: (res) => {
        if (!res.datos) return;
        this.state.clear();
        this.activeLaneIds.set(new Set());
        
        const solicitudes = res.datos as any[];
        const deptosEnUso = new Set<string>();
        
        solicitudes.forEach(s => {
          if (s.departamentoActual) deptosEnUso.add(s.departamentoActual);
        });

        const activeDepts = this.departamentos().filter(d => deptosEnUso.has(d.nombre));
        
        activeDepts.forEach((dept) => {
          this.state.addLane(dept.id, dept.nombre);
          this.activeLaneIds.update(s => new Set(s).add(dept.id));
        });

        const laneXOffset = 40;
        let yOffset = 80;
        
        solicitudes.forEach((s) => {
           const depto = this.departamentos().find(d => d.nombre === s.departamentoActual);
           if (!depto) return;
           const lane = this.state.lanes().find(l => l.departmentId === depto.id);
           if (!lane) return;

           const nodesInLane = this.state.nodes().filter(n => n.parentLaneId === lane.id);
           // Calculate grid position to prevent overlap
           const columns = 4;
           const col = nodesInLane.length % columns;
           const row = Math.floor(nodesInLane.length / columns);
           
           const posX = lane.position.x + laneXOffset + (col * 260);
           const posY = lane.position.y + yOffset + (row * 120);

           const titulo = s.titulo || 'Sin Título';
           const desc = s.descripcion ? (s.codigoSeguimiento + ' - ' + s.descripcion) : s.codigoSeguimiento;
           
           // Map state to visual NodeType
           let nodeType: any = 'solicitud';
           if (s.estado === 'PENDIENTE') nodeType = 'estado-pendiente';
           else if (s.estado === 'EN_REVISION') nodeType = 'estado-revision';
           else if (s.estado === 'APROBADO') nodeType = 'estado-aprobado';
           else if (s.estado === 'RECHAZADO') nodeType = 'estado-rechazado';
           
           const node = this.state.addNode(nodeType, titulo, lane.id, { x: posX, y: posY });
           this.state.updateNodeDescription(node.id, desc);
           
           // Store the whole data object
           const updatedNodes = this.state.nodes().map(n => n.id === node.id ? { ...n, data: s } : n);
           this.state.nodes.set(updatedNodes);
        });
        
        setTimeout(() => this.zoomFit(), 100);
      },
      error: (err) => console.error('Error al cargar solicitudes reales', err)
    });
  }
}
