import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PALETTE_ITEMS, PaletteItem, NODE_COLORS } from '../../models/board.models';
import { FFlowModule } from '@foblex/flow';
import { LucideAngularModule, Blocks, GripVertical, Play, Square, CheckCircle, HelpCircle, Layers, Clock, Mail, Plus } from 'lucide-angular';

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
  imports: [FFlowModule, LucideAngularModule],
  template: `
    <div class="board-palette">
      <div class="board-palette__header">
        <lucide-icon name="blocks" [size]="16" class="board-palette__header-icon"></lucide-icon>
        <span class="board-palette__title">Componentes</span>
        <span class="board-palette__badge">{{ items.length }}</span>
      </div>

      <div class="board-palette__list">
        @for (item of items; track item.type) {
          <div class="board-palette__item"
               fExternalItem
               [fData]="item">
            <lucide-icon [name]="iconFor(item.type)" class="board-palette__item-icon" [size]="16" [strokeWidth]="2.5"
                  [style.background]="colorFor(item.type).border"
                  [style.box-shadow]="'2px 2px 0 ' + colorFor(item.type).text"></lucide-icon>
            <div class="board-palette__item-text">
              <span class="board-palette__item-label">{{ item.label }}</span>
              <span class="board-palette__item-desc">{{ item.description }}</span>
            </div>
          </div>
        }
      </div>

      <div class="board-palette__footer">
        <lucide-icon name="grip-vertical" [size]="14" class="board-palette__footer-hint"></lucide-icon>
        Arrastra al canvas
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
      overflow: hidden;
      box-shadow: 4px 4px 0 #0f172a;
    }

    .board-palette__header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.7rem 0.85rem;
      border-bottom: 3px solid #0f172a;
      background: #ffffff;
      color: #0f172a;
    }

    .board-palette__header-icon {
      font-size: 1rem;
      color: #16a34a;
    }

    .board-palette__title {
      font-size: 0.68rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      font-family: monospace;
    }

    .board-palette__badge {
      margin-left: auto;
      font-size: 0.6rem;
      font-weight: 900;
      font-family: monospace;
      background: #16a34a;
      border: 1px solid #0f172a;
      padding: 0.1rem 0.4rem;
      color: #ffffff;
    }

    .board-palette__list {
      display: flex;
      flex-direction: column;
      gap: 1px;
      padding: 0.35rem;
      max-height: 520px;
      overflow-y: auto;
    }

    .board-palette__item {
      display: flex;
      align-items: center;
      gap: 0.55rem;
      padding: 0.5rem 0.6rem;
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
      width: 1.85rem;
      height: 1.85rem;
      display: grid;
      place-items: center;
      font-size: 0.95rem;
      color: #fff;
      border: 2px solid #0f172a;
      flex-shrink: 0;
      transition: transform 100ms ease;
    }

    .board-palette__item:hover .board-palette__item-icon {
      transform: rotate(-4deg);
    }

    .board-palette__item-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .board-palette__item-label {
      font-size: 0.75rem;
      font-weight: 800;
      color: #0f172a;
    }

    .board-palette__item-desc {
      font-size: 0.6rem;
      color: #64748b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-weight: 600;
    }

    .board-palette__footer {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.3rem;
      padding: 0.55rem 0.85rem;
      border-top: 2px solid #e2e8f0;
      text-align: center;
      background: #f8fafc;
      font-size: 0.6rem;
      color: #94a3b8;
      font-weight: 700;
      letter-spacing: 0.03em;
    }

    .board-palette__footer-hint {
      font-size: 0.85rem;
      color: #cbd5e1;
    }
  `]
})
export class BoardPaletteComponent {
  readonly items = PALETTE_ITEMS;

  colorFor(type: string) {
    return NODE_COLORS[type as keyof typeof NODE_COLORS] ?? NODE_COLORS['task'];
  }

  iconFor(type: string): string {
    const map: Record<string, string> = {
      start: 'play',
      end: 'square',
      task: 'check-circle',
      decision: 'help-circle',
      subprocess: 'layers',
      timer: 'clock',
      message: 'mail',
      parallel: 'plus',
    };
    return map[type] ?? 'circle';
  }
}
