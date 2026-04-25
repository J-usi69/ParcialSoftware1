import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { BoardNode, NODE_COLORS } from '../../models/board.models';

/**
 * Renders a single workflow node inside the Foblex canvas.
 *
 * Displays an icon, label, and input/output connectors.
 * Visual style is derived from the node type.
 */
@Component({
  selector: 'app-board-node',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (node(); as n) {
      <div class="board-node"
           [style.--node-bg]="colors(n.type).bg"
           [style.--node-border]="colors(n.type).border"
           [style.--node-text]="colors(n.type).text"
           [class.board-node--selected]="selected()">
        <div class="board-node__body">
          <span class="board-node__label">{{ n.label }}</span>
          <span class="board-node__type">{{ n.type }}</span>
        </div>
      </div>
    }
  `,
  styles: [`
    :host { display: block; }

    .board-node {
      min-width: 140px;
      padding: 0.75rem 1rem;
      border-radius: 0.35rem;
      border: 3px solid #0f172a;
      background: var(--node-bg);
      cursor: pointer;
      transition: all 150ms ease;
      user-select: none;
      box-shadow: 4px 4px 0 #0f172a;
    }

    .board-node:hover {
      transform: translate(-2px, -2px);
      box-shadow: 6px 6px 0 #0f172a;
    }

    .board-node:active {
      transform: translate(2px, 2px);
      box-shadow: 0px 0px 0 #0f172a;
    }

    .board-node--selected {
      border-color: #0ea5e9;
      box-shadow: 4px 4px 0 #0ea5e9;
    }

    .board-node--selected:hover {
      box-shadow: 6px 6px 0 #0ea5e9;
    }

    .board-node__body {
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
    }

    .board-node__label {
      font-size: 0.85rem;
      font-weight: 800;
      color: #0f172a;
      line-height: 1.2;
    }

    .board-node__type {
      font-size: 0.6rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--node-border);
    }
  `]
})
export class BoardNodeComponent {
  readonly node     = input.required<BoardNode>();
  readonly selected = input<boolean>(false);

  colors(type: string) {
    return NODE_COLORS[type as keyof typeof NODE_COLORS] ?? NODE_COLORS['task'];
  }
}
