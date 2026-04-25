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

import { BoardStateService } from './services/board-state.service';
import { BoardPaletteComponent } from './components/board-palette/board-palette.component';
import { BoardNodeComponent } from './components/board-node/board-node.component';
import { BoardInspectorComponent } from './components/board-inspector/board-inspector.component';
import { AdminDepartamentosService, Departamento } from '../../admin/admin-departamentos.service';
import { PaletteItem, LANE_COLORS } from './models/board.models';

/**
 * Full-page workflow whiteboard built on Foblex Flow.
 *
 * Features:
 *  - Swim-lanes per department (fGroup)
 *  - Draggable workflow nodes (fNode)
 *  - Drag-to-connect (f-connection-for-create)
 *  - External item drop from palette (fExternalItem)
 *  - Minimap + zoom + background grid
 *  - Inspector panel for node editing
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
  ],
  providers: [BoardStateService],
  styleUrl: './workflow-board.component.css',
  host: { class: 'board-host' },
  template: `
    <!-- ── Toolbar ── -->
    <div class="board-toolbar">
      <div class="board-toolbar__brand">
        <div class="board-toolbar__mark">WF</div>
        <div>
          <div class="board-toolbar__title">Workflow Board</div>
          <div class="board-toolbar__subtitle">Pizarra de procesos departamentales</div>
        </div>
      </div>

      <div class="board-toolbar__spacer"></div>

      <div class="board-toolbar__actions">
        <button class="board-toolbar__btn" (click)="zoomFit()">
          <span class="material-symbols-rounded" style="font-size: .95rem;">fit_screen</span>
          Ajustar
        </button>
        <button class="board-toolbar__btn" (click)="clearAll()">
          <span class="material-symbols-rounded" style="font-size: .95rem;">delete_sweep</span>
          Limpiar
        </button>
        <a class="board-toolbar__btn" routerLink="/">
          <span class="material-symbols-rounded" style="font-size: .95rem;">arrow_back</span>
          Inicio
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
            <span class="material-symbols-rounded board-lanes-section__icon">view_week</span>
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
                  <span class="material-symbols-rounded board-lanes-section__check">check_circle</span>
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
                    <span class="material-symbols-rounded" style="font-size: .85rem;">close</span>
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
}
