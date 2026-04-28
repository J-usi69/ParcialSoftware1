import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { UpperCasePipe } from '@angular/common';
import { BoardNode, NODE_COLORS } from '../../models/board.models';
import { LucideAngularModule, Play, Square, CheckCircle, HelpCircle, Layers, Clock, Mail, Plus, FileText, Search, Check, X } from 'lucide-angular';

@Component({
  selector: 'app-board-node',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UpperCasePipe, LucideAngularModule],
  template: `
    @if (node(); as n) {
      <div class="node-host" [class.is-selected]="selected()">
        @switch(shapeType(n.type)) {
          
          <!-- CIRCULAR SHAPES: Start, End, Timer -->
          @case('circle') {
            <div class="shape-circle-container" title="{{ n.type | uppercase }}: {{ n.description || n.label }}">
              <div class="shape-circle" 
                   [class.is-end]="n.type === 'end'"
                   [style.background]="colors(n.type).bg" 
                   [style.border-color]="colors(n.type).border"
                   [style.box-shadow]="selected() ? '4px 4px 0 #0ea5e9' : '4px 4px 0 #0f172a'">
                <lucide-icon [name]="iconFor(n.type)"
                      class="shape-icon"
                      [style.color]="n.type === 'end' ? '#7f1d1d' : colors(n.type).text"
                      [size]="28"
                      [strokeWidth]="2.5">
                </lucide-icon>
              </div>
              <div class="shape-label">{{ n.label }}</div>
            </div>
          }

          <!-- DIAMOND SHAPES: Decision, Parallel -->
          @case('diamond') {
            <div class="shape-diamond-container" title="{{ n.type | uppercase }}: {{ n.description || n.label }}">
              <div class="shape-diamond-wrap">
                <div class="shape-diamond" 
                     [style.background]="colors(n.type).bg" 
                     [style.border-color]="colors(n.type).border"
                     [style.box-shadow]="selected() ? '4px 4px 0 #0ea5e9' : '4px 4px 0 #0f172a'">
                </div>
                <lucide-icon [name]="iconFor(n.type)"
                      class="shape-icon-overlay" 
                      [style.color]="colors(n.type).text"
                      [size]="28"
                      [strokeWidth]="2.5">
                </lucide-icon>
              </div>
              <div class="shape-label">{{ n.label }}</div>
            </div>
          }

          <!-- RECTANGLE SHAPES: Task, Subprocess, Message -->
          @default {
            <div class="shape-rectangle" 
                 [style.background]="colors(n.type).bg" 
                 [style.border-color]="colors(n.type).border"
                 [style.box-shadow]="selected() ? '4px 4px 0 #0ea5e9' : '4px 4px 0 #0f172a'"
                 title="{{ n.type | uppercase }}: {{ n.description || n.label }}">
                 
              <!-- Accent bar -->
              <div class="rect-accent" [style.background]="colors(n.type).border"></div>
              
              <div class="rect-body">
                <div class="rect-icon-wrap" [style.background]="colors(n.type).border">
                  <lucide-icon [name]="iconFor(n.type)" class="rect-icon" [size]="16" [strokeWidth]="2.5"></lucide-icon>
                </div>
                <div class="rect-info">
                  <span class="rect-label">{{ n.label }}</span>
                  <span class="rect-type" [style.color]="colors(n.type).text">{{ n.type | uppercase }}</span>
                </div>
              </div>
              
              @if (n.type === 'subprocess') {
                <div class="subprocess-marker">
                   <lucide-icon name="plus" [size]="16" [strokeWidth]="3" style="color: #0f172a;"></lucide-icon>
                </div>
              }
              
              @if (n.description) {
                <div class="rect-desc">{{ n.description }}</div>
              }
            </div>
          }
        }
      </div>
    }
  `,
  styles: [`
    :host { 
      display: block; 
      /* Important: overflow visible so labels can extend outside the exact bounds of the shape */
      overflow: visible; 
    }

    .node-host {
      cursor: pointer;
      user-select: none;
      transition: all 150ms ease;
      position: relative;
    }

    .node-host:hover {
      transform: translate(-2px, -2px);
    }

    .node-host:active {
      transform: translate(2px, 2px);
    }

    /* ─── Common Label for Circle/Diamond ─── */
    .shape-label {
      position: absolute;
      top: calc(100% + 8px);
      left: 50%;
      transform: translateX(-50%);
      font-size: 0.75rem;
      font-weight: 800;
      color: #0f172a;
      text-align: center;
      line-height: 1.2;
      max-width: 120px;
      word-wrap: break-word;
      background: rgba(255, 255, 255, 0.7);
      padding: 2px 4px;
      border-radius: 4px;
      z-index: 10;
    }

    /* ─── Circle Shape ─── */
    .shape-circle-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      position: relative;
    }

    .shape-circle {
      width: 60px;
      height: 60px;
      border-radius: 50%;
      border: 3px solid #0f172a;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 150ms ease;
    }
    
    .shape-circle.is-end {
      border-width: 5px;
    }

    .shape-icon {
      font-size: 1.8rem;
    }

    /* ─── Diamond Shape ─── */
    .shape-diamond-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      position: relative;
    }

    .shape-diamond-wrap {
      position: relative;
      width: 70px;
      height: 70px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .shape-diamond {
      position: absolute;
      width: 56px;
      height: 56px;
      border: 3px solid #0f172a;
      transform: rotate(45deg);
      transition: all 150ms ease;
    }

    .shape-icon-overlay {
      position: relative;
      z-index: 2;
      font-size: 2rem;
    }

    /* ─── Rectangle Shape ─── */
    .shape-rectangle {
      min-width: 160px;
      max-width: 240px;
      border: 3px solid #0f172a;
      transition: all 150ms ease;
      overflow: hidden;
      position: relative;
    }

    .is-selected .shape-circle,
    .is-selected .shape-diamond,
    .is-selected .shape-rectangle {
      border-color: #0ea5e9 !important;
    }

    .rect-accent {
      height: 4px;
      width: 100%;
    }

    .rect-body {
      display: flex;
      align-items: center;
      gap: 0.55rem;
      padding: 0.6rem 0.75rem 0.5rem;
    }

    .rect-icon-wrap {
      width: 2rem;
      height: 2rem;
      display: grid;
      place-items: center;
      flex-shrink: 0;
      border: 2px solid #0f172a;
      box-shadow: 2px 2px 0 #0f172a;
    }

    .rect-icon {
      font-size: 1rem;
      color: #fff;
    }

    .rect-info {
      display: flex;
      flex-direction: column;
      gap: 0.1rem;
      min-width: 0;
    }

    .rect-label {
      font-size: 0.8rem;
      font-weight: 800;
      color: #0f172a;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .rect-type {
      font-size: 0.55rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      font-family: monospace;
    }
    
    .subprocess-marker {
      display: flex;
      justify-content: center;
      margin-bottom: 4px;
    }

    .rect-desc {
      font-size: 0.62rem;
      color: #475569;
      padding: 0 0.75rem 0.5rem;
      line-height: 1.35;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      border-top: 1px dashed #cbd5e1;
      margin-top: 0.15rem;
      padding-top: 0.35rem;
    }
  `]
})
export class BoardNodeComponent {
  readonly node     = input.required<BoardNode>();
  readonly selected = input<boolean>(false);

  shapeType(type: string): 'circle' | 'diamond' | 'rectangle' {
    if (['start', 'end', 'timer'].includes(type)) return 'circle';
    if (['decision', 'parallel'].includes(type)) return 'diamond';
    return 'rectangle';
  }

  colors(type: string) {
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
      solicitud: 'file-text',
      'estado-pendiente': 'clock',
      'estado-revision': 'search',
      'estado-aprobado': 'check',
      'estado-rechazado': 'x',
    };
    return map[type] ?? 'circle';
  }
}
