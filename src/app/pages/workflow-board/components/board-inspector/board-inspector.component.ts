import { ChangeDetectionStrategy, Component, inject, effect } from '@angular/core';
import { DecimalPipe, UpperCasePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { BoardStateService } from '../../services/board-state.service';
import { NODE_COLORS, BoardNode } from '../../models/board.models';
import { LucideAngularModule, SlidersHorizontal, Trash2, Pointer, Play, Square, CheckCircle, HelpCircle, Layers, Clock, Mail, Plus, ExternalLink, Search, Check, X, FileText, Sparkles } from 'lucide-angular';
import { AsistenteIAService } from '../../../../api/api/asistenteIA.service';
import { AuthService } from '../../../../auth/auth.service';
import { signal } from '@angular/core';

/**
 * Right-side inspector panel that shows details of the selected node
 * and allows inline editing of its label and description.
 */
@Component({
  selector: 'app-board-inspector',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, UpperCasePipe, LucideAngularModule, RouterLink],
  template: `
    <div class="board-inspector">
      <div class="board-inspector__header">
        <lucide-icon name="sliders-horizontal" [size]="16" class="board-inspector__icon"></lucide-icon>
        <span class="board-inspector__title">Inspector</span>
      </div>

      @if (state.selectedNode(); as node) {
        <div class="board-inspector__body">
          <!-- Type badge -->
          <div class="board-inspector__type-badge"
               [style.background]="colorFor(node.type).bg"
               [style.border-color]="colorFor(node.type).border"
               [style.color]="colorFor(node.type).text">
            <lucide-icon [name]="iconFor(node.type)" [size]="16" [strokeWidth]="2.5"></lucide-icon>
            {{ node.type | uppercase }}
          </div>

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

          <!-- Description -->
          <div class="board-inspector__field">
            <label class="board-inspector__label">Descripción</label>
            <textarea
              class="board-inspector__textarea"
              [value]="node.description ?? ''"
              (input)="onDescriptionChange($event, node.id)"
              placeholder="Descripción del nodo..."
              rows="3"></textarea>
          </div>

          <!-- Position (read only) -->
          <div class="board-inspector__field">
            <label class="board-inspector__label">Posición</label>
            <div class="board-inspector__coords">
              <span class="board-inspector__coord">
                <span class="board-inspector__coord-key">X</span>
                {{ node.position.x | number:'1.0-0' }}
              </span>
              <span class="board-inspector__coord">
                <span class="board-inspector__coord-key">Y</span>
                {{ node.position.y | number:'1.0-0' }}
              </span>
            </div>
          </div>

          <!-- Lane -->
          @if (node.parentLaneId) {
            <div class="board-inspector__field">
              <label class="board-inspector__label">Calle</label>
              <span class="board-inspector__value">{{ getLaneName(node.parentLaneId) }}</span>
            </div>
          }

          @if (node.data?.id) {
            <a class="board-inspector__action-link" [routerLink]="['/detalle', node.data.id]">
              <lucide-icon name="external-link" [size]="16"></lucide-icon>
              Ver Solicitud Completa
            </a>
            
            <!-- Boton de sugerencia IA -->
            <button class="board-inspector__ai-btn" (click)="pedirSugerenciaIA(node)" [disabled]="aiLoading()">
              <lucide-icon name="sparkles" [size]="16"></lucide-icon>
              {{ aiLoading() ? 'ANALIZANDO...' : 'SUGERENCIA IA' }}
            </button>
            
            @if (aiResponse()) {
              <div class="board-inspector__ai-response">
                <span class="board-inspector__ai-badge">SYS_IA_RESPONSE</span>
                <p class="board-inspector__ai-text">{{ aiResponse() }}</p>
              </div>
            }
          }

          <!-- Delete -->
          <button class="board-inspector__delete" (click)="deleteNode(node.id)">
            <lucide-icon name="trash-2" [size]="16"></lucide-icon>
            Eliminar nodo
          </button>
        </div>
      } @else {
        <div class="board-inspector__empty">
          <lucide-icon name="pointer" [size]="40" style="color: #cbd5e1;"></lucide-icon>
          <p class="board-inspector__empty-title">Sin selección</p>
          <p class="board-inspector__empty-hint">Haz clic en un nodo del canvas para inspeccionar sus propiedades</p>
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
          <span class="board-inspector__stat-label">Edges</span>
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
      overflow: hidden;
      box-shadow: -4px 4px 0 #0f172a;
      height: 100%;
    }

    .board-inspector__header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.7rem 0.85rem;
      border-bottom: 3px solid #0f172a;
      background: #ffffff;
      color: #0f172a;
    }

    .board-inspector__icon {
      font-size: 1rem;
      color: #16a34a;
    }

    .board-inspector__title {
      font-size: 0.68rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      font-family: monospace;
    }

    .board-inspector__body {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding: 0.85rem;
      flex: 1;
      overflow-y: auto;
    }

    .board-inspector__type-badge {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.4rem 0.7rem;
      border: 2px solid;
      font-size: 0.65rem;
      font-weight: 900;
      font-family: monospace;
      letter-spacing: 0.08em;
      box-shadow: 2px 2px 0 #0f172a;
      align-self: flex-start;
    }

    .board-inspector__field {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }

    .board-inspector__label {
      font-size: 0.6rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #64748b;
      font-family: monospace;
    }

    .board-inspector__input {
      border: 2px solid #0f172a;
      background: #f8fafc;
      padding: 0.45rem 0.65rem;
      font-size: 0.8rem;
      font-weight: 700;
      color: #0f172a;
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

    .board-inspector__textarea {
      border: 2px solid #0f172a;
      background: #f8fafc;
      padding: 0.45rem 0.65rem;
      font-size: 0.75rem;
      font-weight: 600;
      color: #334155;
      outline: none;
      transition: all 150ms ease;
      box-shadow: 2px 2px 0 #0f172a;
      resize: vertical;
      font-family: inherit;
      min-height: 50px;
    }

    .board-inspector__textarea:focus {
      border-color: #0ea5e9;
      background: #ffffff;
      box-shadow: 3px 3px 0 #0ea5e9;
      transform: translate(-1px, -1px);
    }

    .board-inspector__coords {
      display: flex;
      gap: 0.5rem;
    }

    .board-inspector__coord {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      font-size: 0.8rem;
      font-weight: 700;
      font-family: monospace;
      color: #0f172a;
      background: #f1f5f9;
      padding: 0.3rem 0.5rem;
      border: 1px solid #e2e8f0;
      flex: 1;
    }

    .board-inspector__coord-key {
      font-size: 0.55rem;
      font-weight: 900;
      color: #94a3b8;
    }

    .board-inspector__value {
      font-size: 0.8rem;
      font-weight: 700;
      color: #0f172a;
      background: #f1f5f9;
      padding: 0.35rem 0.5rem;
      border: 1px solid #e2e8f0;
    }

    .board-inspector__delete {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.4rem;
      margin-top: auto;
      padding: 0.5rem;
      border: 2px solid #0f172a;
      background: #fca5a5;
      color: #7f1d1d;
      font-size: 0.7rem;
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
      gap: 0.4rem;
      padding: 2.5rem 1rem;
      text-align: center;
      flex: 1;
    }

    .board-inspector__empty-title {
      font-size: 0.75rem;
      font-weight: 800;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }

    .board-inspector__action-link {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.4rem;
      padding: 0.5rem;
      border: 2px solid #0f172a;
      background: #bae6fd;
      color: #0369a1;
      font-size: 0.7rem;
      font-weight: 800;
      text-decoration: none;
      transition: all 150ms ease;
      box-shadow: 2px 2px 0 #0f172a;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 0.5rem;
    }

    .board-inspector__action-link:hover {
      background: #7dd3fc;
      transform: translate(-1px, -1px);
      box-shadow: 3px 3px 0 #0f172a;
    }

    .board-inspector__action-link:active {
      transform: translate(2px, 2px);
      box-shadow: 0px 0px 0 #0f172a;
    }

    .board-inspector__ai-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.4rem;
      padding: 0.5rem;
      border: 2px solid #0f172a;
      background: #fbcfe8;
      color: #be185d;
      font-size: 0.7rem;
      font-weight: 800;
      text-decoration: none;
      transition: all 150ms ease;
      box-shadow: 2px 2px 0 #0f172a;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 0.5rem;
      cursor: pointer;
    }
    .board-inspector__ai-btn:hover:not(:disabled) {
      background: #f9a8d4;
      transform: translate(-1px, -1px);
      box-shadow: 3px 3px 0 #0f172a;
    }
    .board-inspector__ai-btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .board-inspector__ai-response {
      border: 2px solid #0f172a;
      background: #fdf2f8;
      padding: 0.5rem;
      margin-bottom: 0.5rem;
      box-shadow: 2px 2px 0 #0f172a;
    }
    
    .board-inspector__ai-badge {
      display: inline-block;
      font-size: 0.55rem;
      font-weight: 900;
      color: #be185d;
      background: #fbcfe8;
      padding: 0.1rem 0.3rem;
      border: 1px solid #be185d;
      margin-bottom: 0.3rem;
      font-family: monospace;
    }
    
    .board-inspector__ai-text {
      font-size: 0.7rem;
      color: #0f172a;
      font-family: monospace;
      white-space: pre-wrap;
      line-height: 1.4;
    }

    .board-inspector__empty-hint {
      font-size: 0.62rem;
      color: #94a3b8;
      font-weight: 500;
      line-height: 1.4;
      max-width: 180px;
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
      gap: 0.1rem;
      padding: 0.6rem 0.4rem;
    }

    .board-inspector__stat:not(:last-child) {
      border-right: 3px solid #0f172a;
    }

    .board-inspector__stat-value {
      font-size: 1.2rem;
      font-weight: 900;
      color: #0f172a;
      font-family: monospace;
    }

    .board-inspector__stat-label {
      font-size: 0.55rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #64748b;
      font-family: monospace;
    }
  `]
})
export class BoardInspectorComponent {
  readonly state = inject(BoardStateService);
  private readonly asistenteIA = inject(AsistenteIAService);
  private readonly auth = inject(AuthService);
  
  readonly aiLoading = signal(false);
  readonly aiResponse = signal<string | null>(null);

  // Auto-clear IA response when selection changes
  constructor() {
    // When selectedNode changes, reset IA state
    effect(() => {
      const node = this.state.selectedNode();
      this.aiResponse.set(null);
      this.aiLoading.set(false);
    });
  }

  onLabelChange(event: Event, nodeId: string): void {
    const value = (event.target as HTMLInputElement).value;
    this.state.updateNodeLabel(nodeId, value);
  }

  onDescriptionChange(event: Event, nodeId: string): void {
    const value = (event.target as HTMLTextAreaElement).value;
    this.state.updateNodeDescription(nodeId, value);
  }

  deleteNode(nodeId: string): void {
    this.state.removeNode(nodeId);
  }

  getLaneName(laneId: string): string {
    return this.state.lanes().find(l => l.id === laneId)?.departmentName ?? 'Sin calle';
  }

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
      solicitud: 'file-text',
      'estado-pendiente': 'clock',
      'estado-revision': 'search',
      'estado-aprobado': 'check',
      'estado-rechazado': 'x',
    };
    return map[type] ?? 'circle';
  }

  pedirSugerenciaIA(node: BoardNode): void {
    if (!node.data) return;
    
    this.aiLoading.set(true);
    this.aiResponse.set(null);
    
    const prompt = `Actúa como un experto en Workflow de empresas neo-brutalistas.
Analiza la siguiente solicitud que se encuentra en el estado "${node.data.estado}".
Título: "${node.data.titulo}"
Descripción: "${node.data.descripcion}"
Departamento actual: "${node.data.departamentoActual}"

Por favor, dame una breve sugerencia de 2 a 3 oraciones sobre cuál debería ser el próximo paso operativo o cómo el operador debería tratar esta solicitud de forma óptima.`;

    const request = {
      mensaje: prompt,
      usuarioId: this.auth.currentUser()?.username || 'anonymous'
    };

    this.asistenteIA.enviarMensajeUsuario(request).subscribe({
      next: (res) => {
        if (res.datos?.respuesta) {
          this.aiResponse.set(res.datos.respuesta);
        } else {
          this.aiResponse.set('La IA no pudo procesar la solicitud.');
        }
        this.aiLoading.set(false);
      },
      error: () => {
        this.aiResponse.set('Error de conexión con el núcleo IA.');
        this.aiLoading.set(false);
      }
    });
  }
}
