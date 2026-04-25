import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { PALETTE_ITEMS, PaletteItem } from '../../models/board.models';
import { FFlowModule } from '@foblex/flow';

/**
 * Sidebar toolbox — users drag items from here onto the canvas.
 *
 * Each item uses fExternalItem so Foblex Flow can create
 * a node on drop inside the canvas.
 */
@Component({
  selector: 'app-board-palette',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FFlowModule],
  template: `
    <div class="board-palette">
      <div class="board-palette__header">
        <span class="board-palette__icon material-symbols-rounded">widgets</span>
        <span class="board-palette__title">Componentes</span>
      </div>

      <div class="board-palette__list">
        @for (item of items; track item.type) {
          <div class="board-palette__item"
               fExternalItem
               [fData]="item">
            <span class="board-palette__item-icon material-symbols-rounded">{{ item.icon }}</span>
            <div class="board-palette__item-text">
              <span class="board-palette__item-label">{{ item.label }}</span>
              <span class="board-palette__item-desc">{{ item.description }}</span>
            </div>
          </div>
        }
      </div>

      <div class="board-palette__footer">
        <span class="text-[11px] text-slate-400 leading-snug">
          Arrastra un componente al canvas para agregarlo al flujo
        </span>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; }

    .board-palette {
      display: flex;
      flex-direction: column;
      background: #ffffff;
      border: 3px solid #0f172a;
      border-radius: 0.5rem;
      overflow: hidden;
      box-shadow: 4px 4px 0 #0f172a;
    }

    .board-palette__header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.75rem 1rem;
      border-bottom: 3px solid #0f172a;
      background: #f8fafc;
    }

    .board-palette__icon {
      font-size: 1.1rem;
      color: #0f172a;
    }

    .board-palette__title {
      font-size: 0.7rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #334155;
    }

    .board-palette__list {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 0.5rem;
      max-height: 520px;
      overflow-y: auto;
    }

    .board-palette__item {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      padding: 0.55rem 0.75rem;
      border-radius: 0.35rem;
      cursor: grab;
      border: 2px solid transparent;
      transition: all 150ms ease;
    }

    .board-palette__item:hover {
      background: #f1f5f9;
      border-color: #0f172a;
      transform: translate(-1px, -1px);
      box-shadow: 3px 3px 0 #0f172a;
    }

    .board-palette__item:active {
      cursor: grabbing;
      transform: translate(2px, 2px);
      box-shadow: 0px 0px 0 #0f172a;
    }

    .board-palette__item-icon {
      width: 2rem;
      height: 2rem;
      display: grid;
      place-items: center;
      border-radius: 0.35rem;
      font-size: 1rem;
      color: #fff;
      background: #0ea5e9;
      border: 2px solid #0f172a;
      box-shadow: 2px 2px 0 #0f172a;
      flex-shrink: 0;
    }

    .board-palette__item-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .board-palette__item-label {
      font-size: 0.8rem;
      font-weight: 800;
      color: #0f172a;
    }

    .board-palette__item-desc {
      font-size: 0.65rem;
      color: #475569;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-weight: 600;
    }

    .board-palette__footer {
      padding: 0.6rem 1rem;
      border-top: 2px solid #0f172a;
      text-align: center;
      background: #f8fafc;
    }
  `]
})
export class BoardPaletteComponent {
  readonly items = PALETTE_ITEMS;
}
