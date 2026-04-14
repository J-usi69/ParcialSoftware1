import { Component, computed, input, output } from '@angular/core';
import {
  DetalleEstado,
  DetalleTransicion,
  EstadoWorkflow,
  ESTADO_VISUAL_CONFIG,
  DESCRIPCION_ESTADO
} from '../../models/workflow.models';

/**
 * Animated overlay panel that shows rich details when clicking diagram nodes/edges.
 * Appears as a floating modal over the diagram area with slide-in animation.
 */
@Component({
  selector: 'app-flow-inspector',
  standalone: true,
  template: `
    <!-- Backdrop: only visible when something is selected -->
    @if (isActive()) {
      <div class="inspector-backdrop" (click)="reset.emit()"></div>
      <div class="inspector-panel">
        <!-- Close button -->
        <button type="button" (click)="reset.emit()" class="inspector-close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>

        @if (estadoDetalle(); as det) {
          <!-- NODE SELECTED STATE -->
          <div class="inspector-content">
            <!-- Visual Header -->
            <div class="inspector-hero" [style.--accent]="getAccent(det.estado)">
              <div class="inspector-hero__icon-wrap">
                <svg class="inspector-hero__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path [attr.d]="getIconPath(det.estado)" />
                </svg>
              </div>
              <div class="inspector-hero__info">
                <span class="inspector-hero__tag">NODO SELECCIONADO</span>
                <h3 class="inspector-hero__title">{{ det.etiqueta }}</h3>
                <span class="inspector-hero__count" [style.color]="getAccent(det.estado)">{{ det.total }} solicitudes</span>
              </div>
            </div>

            <!-- Status bar -->
            <div class="inspector-status-bar" [style.background]="getAccent(det.estado)"></div>

            <!-- Description -->
            <div class="inspector-section">
              <span class="inspector-section__label">DESCRIPCION_DEL_ESTADO</span>
              <p class="inspector-section__text">{{ det.descripcion }}</p>
            </div>

            <!-- Flow position -->
            <div class="inspector-section">
              <span class="inspector-section__label">POSICION_EN_FLUJO</span>
              <div class="inspector-flow-map">
                @for (step of flowSteps; track step.estado) {
                  <div class="inspector-flow-step"
                       [class.inspector-flow-step--active]="step.estado === det.estado"
                       [style.--step-color]="step.color">
                    <div class="inspector-flow-step__dot"></div>
                    <span class="inspector-flow-step__label">{{ step.label }}</span>
                  </div>
                  @if (!$last) {
                    <div class="inspector-flow-step__connector"></div>
                  }
                }
              </div>
            </div>

            <!-- Stats -->
            <div class="inspector-section">
              <span class="inspector-section__label">METRICAS_RAPIDAS</span>
              <div class="inspector-metrics">
                <div class="inspector-metric">
                  <span class="inspector-metric__value" [style.color]="getAccent(det.estado)">{{ det.total }}</span>
                  <span class="inspector-metric__label">EN ESTE ESTADO</span>
                </div>
                <div class="inspector-metric">
                  <span class="inspector-metric__value">{{ totalGeneral() }}</span>
                  <span class="inspector-metric__label">TOTAL SISTEMA</span>
                </div>
                <div class="inspector-metric">
                  <span class="inspector-metric__value">{{ getPercentage(det.total) }}%</span>
                  <span class="inspector-metric__label">DEL TOTAL</span>
                </div>
              </div>
            </div>

            <!-- Actions -->
            <div class="inspector-actions">
              <button type="button" (click)="enterFlow.emit()" class="inspector-btn inspector-btn--primary" [style.background]="getAccent(det.estado)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="inspector-btn__icon">
                  <path d="M3 12h18m-6-6l6 6-6 6" />
                </svg>
                FILTRAR REGISTROS POR ESTADO
              </button>
              <button type="button" (click)="openCase.emit()" [disabled]="!hasCaseTarget()" class="inspector-btn inspector-btn--outline">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="inspector-btn__icon">
                  <path d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
                ABRIR PRIMER CASO
              </button>
            </div>
          </div>
        } @else if (transicionDetalle(); as trans) {
          <!-- EDGE SELECTED STATE -->
          <div class="inspector-content">
            <div class="inspector-hero" style="--accent: #2563eb">
              <div class="inspector-hero__icon-wrap">
                <svg class="inspector-hero__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M13 5l7 7-7 7M5 12h14" />
                </svg>
              </div>
              <div class="inspector-hero__info">
                <span class="inspector-hero__tag">TRANSICION SELECCIONADA</span>
                <h3 class="inspector-hero__title">{{ trans.titulo }}</h3>
              </div>
            </div>

            <div class="inspector-status-bar" style="background: #2563eb"></div>

            <div class="inspector-section">
              <span class="inspector-section__label">DESCRIPCION_DEL_PASO</span>
              <p class="inspector-section__text">{{ trans.descripcion }}</p>
            </div>

            <div class="inspector-section">
              <span class="inspector-section__label">RUTA_DE_TRANSICION</span>
              <div class="inspector-transition-route">
                <div class="inspector-transition-node" [style.border-color]="getAccent(trans.desde)">
                  <span class="inspector-transition-node__label">{{ trans.etiquetaDesde }}</span>
                </div>
                <div class="inspector-transition-arrow">
                  <svg viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2.5">
                    <path d="M5 12h14m-6-6l6 6-6 6" />
                  </svg>
                </div>
                <div class="inspector-transition-node" [style.border-color]="getAccent(trans.hacia)">
                  <span class="inspector-transition-node__label">{{ trans.etiquetaHacia }}</span>
                  <span class="inspector-transition-node__count">{{ trans.totalDestino }} en destino</span>
                </div>
              </div>
            </div>

            <div class="inspector-actions">
              <button type="button" (click)="enterFlow.emit()" class="inspector-btn inspector-btn--primary">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="inspector-btn__icon">
                  <path d="M3 12h18m-6-6l6 6-6 6" />
                </svg>
                VER CASOS EN DESTINO
              </button>
            </div>
          </div>
        }
      </div>
    }
  `,
  styles: [`
    .inspector-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.25);
      z-index: 90;
      animation: fade-in 200ms ease;
    }

    @keyframes fade-in {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    .inspector-panel {
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      z-index: 91;
      width: 440px;
      max-width: 92vw;
      max-height: 88vh;
      overflow-y: auto;
      border: 3px solid var(--theme-border-text-color);
      background: #ffffff;
      box-shadow: 12px 12px 0 0 var(--theme-border-text-color);
      animation: panel-enter 250ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    @keyframes panel-enter {
      from {
        opacity: 0;
        transform: translate(-50%, -46%);
      }
      to {
        opacity: 1;
        transform: translate(-50%, -50%);
      }
    }

    .inspector-close {
      position: absolute;
      top: 0.75rem;
      right: 0.75rem;
      width: 1.5rem;
      height: 1.5rem;
      border: 2px solid var(--theme-border-text-color);
      background: #ffffff;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 5;
      transition: all 120ms ease;
    }

    .inspector-close svg {
      width: 0.7rem;
      height: 0.7rem;
      color: var(--theme-border-text-color);
    }

    .inspector-close:hover {
      background: var(--theme-border-text-color);
    }

    .inspector-close:hover svg {
      color: #ffffff;
    }

    .inspector-content {
      display: flex;
      flex-direction: column;
    }

    /* ---- HERO ---- */
    .inspector-hero {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 1.25rem 3rem 1rem 1.25rem;
    }

    .inspector-hero__icon-wrap {
      width: 2.5rem;
      height: 2.5rem;
      border: 2px solid var(--accent, #2563eb);
      background: color-mix(in srgb, var(--accent, #2563eb) 10%, transparent);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .inspector-hero__icon {
      width: 1.1rem;
      height: 1.1rem;
      color: var(--accent, #2563eb);
    }

    .inspector-hero__info {
      flex: 1;
      min-width: 0;
    }

    .inspector-hero__tag {
      font-size: 0.55rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.2em;
      color: #64748b;
    }

    .inspector-hero__title {
      font-size: 1.25rem;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--theme-border-text-color);
      line-height: 1.3;
    }

    .inspector-hero__count {
      font-size: 0.7rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      line-height: 1;
      margin-top: 0.15rem;
    }

    .inspector-status-bar {
      height: 3px;
      width: 100%;
    }

    /* ---- SECTIONS ---- */
    .inspector-section {
      padding: 0.85rem 1.25rem;
      border-bottom: 1px solid #e2e8f0;
    }

    .inspector-section__label {
      display: block;
      font-size: 0.55rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.22em;
      color: #94a3b8;
      margin-bottom: 0.5rem;
    }

    .inspector-section__text {
      font-size: 0.8rem;
      line-height: 1.7;
      color: #334155;
    }

    /* ---- FLOW MAP ---- */
    .inspector-flow-map {
      display: flex;
      align-items: center;
      gap: 0;
      flex-wrap: wrap;
    }

    .inspector-flow-step {
      display: flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.25rem 0.45rem;
      border: 1.5px solid #e2e8f0;
      background: #f8fafc;
      transition: all 150ms ease;
    }

    .inspector-flow-step--active {
      border-color: var(--step-color, #2563eb);
      background: color-mix(in srgb, var(--step-color, #2563eb) 8%, white);
      box-shadow: 3px 3px 0 0 var(--step-color, #2563eb);
      transform: translate(-1px, -1px);
    }

    .inspector-flow-step__dot {
      width: 6px;
      height: 6px;
      background: var(--step-color, #94a3b8);
    }

    .inspector-flow-step--active .inspector-flow-step__dot {
      background: var(--step-color, #2563eb);
    }

    .inspector-flow-step__label {
      font-size: 0.5rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #64748b;
    }

    .inspector-flow-step--active .inspector-flow-step__label {
      color: var(--theme-border-text-color);
    }

    .inspector-flow-step__connector {
      width: 12px;
      height: 2px;
      background: #cbd5e1;
    }

    /* ---- METRICS ---- */
    .inspector-metrics {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 0.5rem;
    }

    .inspector-metric {
      border: 1.5px solid #e2e8f0;
      padding: 0.5rem;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.15rem;
    }

    .inspector-metric__value {
      font-size: 1.1rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      color: var(--theme-border-text-color);
      line-height: 1;
    }

    .inspector-metric__label {
      font-size: 0.4rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.15em;
      color: #94a3b8;
      text-align: center;
    }

    /* ---- TRANSITION ROUTE ---- */
    .inspector-transition-route {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .inspector-transition-node {
      flex: 1;
      border: 2px solid var(--theme-border-text-color);
      padding: 0.5rem 0.65rem;
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
    }

    .inspector-transition-node__label {
      font-size: 0.6rem;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: var(--theme-border-text-color);
    }

    .inspector-transition-node__count {
      font-size: 0.5rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #64748b;
    }

    .inspector-transition-arrow {
      flex-shrink: 0;
    }

    .inspector-transition-arrow svg {
      width: 1.25rem;
      height: 1.25rem;
    }

    /* ---- ACTIONS ---- */
    .inspector-actions {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding: 1rem 1.25rem;
    }

    .inspector-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      border: 2px solid var(--theme-border-text-color);
      padding: 0.6rem 1rem;
      font-size: 0.6rem;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.16em;
      cursor: pointer;
      transition: all 120ms ease;
    }

    .inspector-btn__icon {
      width: 0.85rem;
      height: 0.85rem;
    }

    .inspector-btn--primary {
      background: #2563eb;
      color: #ffffff;
      box-shadow: 4px 4px 0 0 var(--theme-border-text-color);
    }

    .inspector-btn--primary:hover {
      transform: translate(-1px, -1px);
      box-shadow: 5px 5px 0 0 var(--theme-border-text-color);
    }

    .inspector-btn--outline {
      background: #ffffff;
      color: var(--theme-border-text-color);
    }

    .inspector-btn--outline:hover {
      background: #f1f5f9;
    }

    .inspector-btn:disabled {
      cursor: not-allowed;
      opacity: 0.4;
    }
  `]
})
export class FlowInspectorComponent {
  estadoDetalle = input<DetalleEstado | null>(null);
  transicionDetalle = input<DetalleTransicion | null>(null);
  estadoObjetivo = input<EstadoWorkflow | null>(null);
  hasCaseTarget = input<boolean>(false);
  contadores = input<Record<EstadoWorkflow, number>>({
    PENDIENTE: 0, EN_REVISION: 0, APROBADO: 0, RECHAZADO: 0
  });

  reset = output<void>();
  enterFlow = output<void>();
  openCase = output<void>();

  isActive = computed(() =>
    this.estadoDetalle() !== null || this.transicionDetalle() !== null
  );

  totalGeneral = computed(() => {
    const c = this.contadores();
    return c.PENDIENTE + c.EN_REVISION + c.APROBADO + c.RECHAZADO;
  });

  readonly flowSteps = [
    { estado: 'PENDIENTE' as EstadoWorkflow, label: 'PENDIENTE', color: ESTADO_VISUAL_CONFIG.PENDIENTE.color },
    { estado: 'EN_REVISION' as EstadoWorkflow, label: 'REVISION', color: ESTADO_VISUAL_CONFIG.EN_REVISION.color },
    { estado: 'APROBADO' as EstadoWorkflow, label: 'APROBADO', color: ESTADO_VISUAL_CONFIG.APROBADO.color },
    { estado: 'RECHAZADO' as EstadoWorkflow, label: 'RECHAZADO', color: ESTADO_VISUAL_CONFIG.RECHAZADO.color },
  ];

  getAccent(estado: EstadoWorkflow): string {
    return ESTADO_VISUAL_CONFIG[estado]?.color ?? '#2563eb';
  }

  getIconPath(estado: EstadoWorkflow): string {
    return ESTADO_VISUAL_CONFIG[estado]?.iconPath ?? '';
  }

  getPercentage(count: number): string {
    const total = this.totalGeneral();
    if (total === 0) return '0';
    return ((count / total) * 100).toFixed(0);
  }
}
