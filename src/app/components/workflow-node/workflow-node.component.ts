import { Component, computed, input } from '@angular/core';
import { NgDiagramNodeTemplate, NgDiagramPortComponent, SimpleNode } from 'ng-diagram';
import { WorkflowNodeData } from '../../models/workflow.models';

/**
 * Custom ng-diagram node for workflow state visualization.
 * Implements NgDiagramNodeTemplate to replace the default node with
 * a rich, state-aware visual that includes icon, label, and counter.
 */
@Component({
  selector: 'app-workflow-node',
  standalone: true,
  imports: [NgDiagramPortComponent],
  template: `
    <div class="wf-node" [style.--node-accent]="nodeData().color">
      <!-- Status indicator bar top -->
      <div class="wf-node__status-bar" [style.background]="nodeData().color"></div>

      <div class="wf-node__content">
        <!-- Icon + Label Row -->
        <div class="wf-node__header">
          <div class="wf-node__icon-wrap" [style.background]="nodeData().color + '18'" [style.border-color]="nodeData().color + '40'">
            <svg class="wf-node__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path [attr.d]="nodeData().iconPath" />
            </svg>
          </div>
          <div class="wf-node__title-group">
            <span class="wf-node__label">{{ nodeData().label }}</span>
            <span class="wf-node__sublabel">ESTADO_WORKFLOW</span>
          </div>
        </div>

        <!-- Counter -->
        <div class="wf-node__counter">
          <span class="wf-node__count-value">{{ nodeData().count }}</span>
          <div class="wf-node__count-meta">
            <span class="wf-node__count-label">SOLICITUDES</span>
            <span class="wf-node__count-sublabel">EN ESTE ESTADO</span>
          </div>
        </div>

        <!-- Click hint -->
        <div class="wf-node__hint">
          <svg class="wf-node__hint-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122" />
          </svg>
          <span>CLICK PARA INSPECCIONAR</span>
        </div>
      </div>
    </div>

    <ng-diagram-port id="port-left" type="both" side="left" />
    <ng-diagram-port id="port-right" type="both" side="right" />
  `,
  styles: [`
    :host {
      display: block;
    }

    .wf-node {
      position: relative;
      min-width: 13rem;
      border: 2px solid var(--theme-border-text-color);
      background: #ffffff;
      box-shadow: 4px 4px 0 0 var(--theme-border-text-color);
      transition: border-color 150ms ease, box-shadow 150ms ease, transform 100ms ease;
      overflow: hidden;
      cursor: pointer;
    }

    :host-context(.ng-diagram-node-selected) .wf-node {
      border-color: var(--node-accent, #2563eb);
      box-shadow: 6px 6px 0 0 var(--node-accent, #2563eb);
      transform: translate(-2px, -2px);
    }

    .wf-node__status-bar {
      height: 4px;
      width: 100%;
    }

    .wf-node__content {
      padding: 0.6rem 0.75rem 0.5rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }

    .wf-node__header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .wf-node__icon-wrap {
      width: 1.75rem;
      height: 1.75rem;
      border: 1.5px solid;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .wf-node__icon {
      width: 0.85rem;
      height: 0.85rem;
      color: var(--node-accent, #64748b);
    }

    .wf-node__title-group {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .wf-node__label {
      font-size: 0.65rem;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: var(--theme-border-text-color);
      line-height: 1.2;
    }

    .wf-node__sublabel {
      font-size: 0.45rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.15em;
      color: #94a3b8;
    }

    .wf-node__counter {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.3rem 0;
      border-top: 1px solid #e2e8f0;
    }

    .wf-node__count-value {
      font-size: 1.5rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      color: var(--node-accent, #2563eb);
      line-height: 1;
    }

    .wf-node__count-meta {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .wf-node__count-label {
      font-size: 0.5rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #334155;
    }

    .wf-node__count-sublabel {
      font-size: 0.4rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #94a3b8;
    }

    .wf-node__hint {
      display: flex;
      align-items: center;
      gap: 0.3rem;
      padding-top: 0.25rem;
      border-top: 1px dashed #e2e8f0;
      opacity: 0;
      transition: opacity 200ms ease;
    }

    :host-context(.ng-diagram-node-wrapper:hover) .wf-node__hint {
      opacity: 1;
    }

    .wf-node__hint-icon {
      width: 0.6rem;
      height: 0.6rem;
      color: #94a3b8;
    }

    .wf-node__hint span {
      font-size: 0.4rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.15em;
      color: #94a3b8;
    }
  `]
})
export class WorkflowNodeComponent implements NgDiagramNodeTemplate<WorkflowNodeData> {
  node = input.required<SimpleNode<WorkflowNodeData>>();

  nodeData = computed(() => this.node().data);
}
