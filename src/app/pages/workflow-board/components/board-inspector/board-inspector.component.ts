import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { BoardStateService } from '../../services/board-state.service';

/**
 * Right-side inspector panel that shows details of the selected node
 * and allows inline editing of its label.
 */
@Component({
  selector: 'app-board-inspector',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe],
  template: `
    <div class="board-inspector">
      <div class="board-inspector__header">
        <span class="material-symbols-rounded board-inspector__icon">tune</span>
        <span class="board-inspector__title">Inspector</span>
      </div>

      @if (state.selectedNode(); as node) {
        <div class="board-inspector__body">
          <!-- Label -->
          <div class="board-inspector__field">
            <label class="board-inspector__label">Nombre</label>
            <input
              class="board-inspector__input"
              [value]="node.label"
              (input)="onLabelChange($event, node.id)"
              placeholder="Nombre del nodo"
            />
          </div>

          <!-- Type (read only) -->
          <div class="board-inspector__field">
            <label class="board-inspector__label">Tipo</label>
            <span class="board-inspector__value">{{ node.type }}</span>
          </div>

          <!-- Position (read only) -->
          <div class="board-inspector__field">
            <label class="board-inspector__label">Posición</label>
            <span class="board-inspector__value">
              X: {{ node.position.x | number:'1.0-0' }}, Y: {{ node.position.y | number:'1.0-0' }}
            </span>
          </div>

          <!-- Lane -->
          @if (node.parentLaneId) {
            <div class="board-inspector__field">
              <label class="board-inspector__label">Calle</label>
              <span class="board-inspector__value">{{ getLaneName(node.parentLaneId) }}</span>
            </div>
          }

          <!-- Delete -->
          <button class="board-inspector__delete" (click)="deleteNode(node.id)">
            <span class="material-symbols-rounded" style="font-size: 1rem;">delete</span>
            Eliminar nodo
          </button>
        </div>
      } @else {
        <div class="board-inspector__empty">
          <span class="material-symbols-rounded" style="font-size: 2rem; color: #cbd5e1;">touch_app</span>
          <p>Selecciona un nodo para ver sus propiedades</p>
        </div>
      }

      <!-- Stats -->
      <div class="board-inspector__stats">
        <div class="board-inspector__stat">
          <span class="board-inspector__stat-value">{{ state.nodeCount() }}</span>
          <span class="board-inspector__stat-label">Nodos</span>
        </div>
        <div class="board-inspector__stat">
          <span class="board-inspector__stat-value">{{ state.connectionCount() }}</span>
          <span class="board-inspector__stat-label">Conexiones</span>
        </div>
        <div class="board-inspector__stat">
          <span class="board-inspector__stat-value">{{ state.lanes().length }}</span>
          <span class="board-inspector__stat-label">Calles</span>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; }

    .board-inspector {
      display: flex;
      flex-direction: column;
      background: #ffffff;
      border: 3px solid #0f172a;
      border-radius: 0.5rem;
      overflow: hidden;
      box-shadow: -4px 4px 0 #0f172a;
    }

    .board-inspector__header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.75rem 1rem;
      border-bottom: 3px solid #0f172a;
      background: #f8fafc;
    }

    .board-inspector__icon {
      font-size: 1.1rem;
      color: #0f172a;
    }

    .board-inspector__title {
      font-size: 0.7rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #334155;
    }

    .board-inspector__body {
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
      padding: 1rem;
    }

    .board-inspector__field {
      display: flex;
      flex-direction: column;
      gap: 0.3rem;
    }

    .board-inspector__label {
      font-size: 0.65rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #0f172a;
    }

    .board-inspector__input {
      border: 2px solid #0f172a;
      background: #f8fafc;
      padding: 0.45rem 0.65rem;
      font-size: 0.85rem;
      font-weight: 700;
      color: #0f172a;
      border-radius: 0.25rem;
      outline: none;
      transition: all 150ms ease;
      box-shadow: 2px 2px 0 #0f172a;
    }

    .board-inspector__input:focus {
      border-color: #0ea5e9;
      background: #ffffff;
      box-shadow: 3px 3px 0 #0ea5e9;
      transform: translate(-1px, -1px);
    }

    .board-inspector__value {
      font-size: 0.85rem;
      font-weight: 700;
      color: #0f172a;
      background: #f1f5f9;
      padding: 0.35rem 0.5rem;
      border-radius: 0.25rem;
      border: 1px solid #cbd5e1;
    }

    .board-inspector__delete {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.4rem;
      margin-top: 0.5rem;
      padding: 0.55rem;
      border: 2px solid #0f172a;
      border-radius: 0.35rem;
      background: #fca5a5;
      color: #7f1d1d;
      font-size: 0.75rem;
      font-weight: 800;
      cursor: pointer;
      transition: all 150ms ease;
      box-shadow: 2px 2px 0 #0f172a;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .board-inspector__delete:hover {
      background: #f87171;
      transform: translate(-1px, -1px);
      box-shadow: 3px 3px 0 #0f172a;
    }
    
    .board-inspector__delete:active {
      transform: translate(2px, 2px);
      box-shadow: 0px 0px 0 #0f172a;
    }

    .board-inspector__empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.5rem;
      padding: 2rem 1rem;
      text-align: center;
    }

    .board-inspector__empty p {
      font-size: 0.72rem;
      color: #94a3b8;
      font-weight: 500;
    }

    .board-inspector__stats {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      border-top: 3px solid #0f172a;
      margin-top: auto;
      background: #f8fafc;
    }

    .board-inspector__stat {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.15rem;
      padding: 0.65rem 0.5rem;
    }

    .board-inspector__stat:not(:last-child) {
      border-right: 3px solid #0f172a;
    }

    .board-inspector__stat-value {
      font-size: 1.25rem;
      font-weight: 900;
      color: #0f172a;
    }

    .board-inspector__stat-label {
      font-size: 0.6rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #475569;
    }
  `]
})
export class BoardInspectorComponent {
  readonly state = inject(BoardStateService);

  onLabelChange(event: Event, nodeId: string): void {
    const value = (event.target as HTMLInputElement).value;
    this.state.updateNodeLabel(nodeId, value);
  }

  deleteNode(nodeId: string): void {
    this.state.removeNode(nodeId);
  }

  getLaneName(laneId: string): string {
    return this.state.lanes().find(l => l.id === laneId)?.departmentName ?? 'Sin calle';
  }
}
