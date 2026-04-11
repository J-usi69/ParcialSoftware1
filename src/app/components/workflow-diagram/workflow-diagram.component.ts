import { Component, effect, inject, Injector, input, output, signal, untracked } from '@angular/core';
import { NgDiagramComponent, NgDiagramNodeTemplateMap, SelectionGestureEndedEvent, provideNgDiagram, initializeModel } from 'ng-diagram';
import { WorkflowNodeComponent } from '../workflow-node/workflow-node.component';
import { WorkflowDiagramService } from '../../workflow/workflow-diagram.service';

/**
 * Encapsulates the ng-diagram canvas, grid overlay, and custom node registration.
 * Owns provideNgDiagram() and builds the model internally with its own injector.
 * Delegates selection events to the parent via output signals.
 */
@Component({
  selector: 'app-workflow-diagram',
  standalone: true,
  imports: [NgDiagramComponent],
  providers: [provideNgDiagram()],
  template: `
    <div class="wf-diagram-shell">
      <div class="wf-grid-overlay"></div>
      <ng-diagram
        [model]="diagramModel()"
        [config]="config()"
        [nodeTemplateMap]="nodeTemplateMap"
        (selectionGestureEnded)="onSelectionEnded($event)" />
    </div>
  `,
  styles: [`
    :host {
      display: flex;
      height: 420px;
    }

    .wf-diagram-shell {
      position: relative;
      width: 100%;
      height: 100%;
      border: 2px solid #0f172a;
      background: #ffffff;
      box-shadow: 8px 8px 0 0 #1e293b;
      overflow: hidden;
    }

    .wf-grid-overlay {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background-image:
        linear-gradient(rgba(148, 163, 184, 0.28) 1px, transparent 1px),
        linear-gradient(90deg, rgba(148, 163, 184, 0.28) 1px, transparent 1px);
      background-size: 18px 18px;
      opacity: 0.4;
      z-index: 0;
    }

    /* ---- ng-diagram theme overrides ---- */
    :host ::ng-deep ng-diagram {
      --ngd-node-border-radius: 0;
      --ngd-node-border-size: 0;
      --ngd-node-border-color: transparent;
      --ngd-node-border-color-hover: transparent;
      --ngd-node-background-color: transparent;
      --ngd-selected-node-box-shadow: none;
      --ngd-default-edge-stroke: #2563eb;
      --ngd-default-edge-stroke-hover: #1d4ed8;
      --ngd-default-edge-stroke-selected: #1d4ed8;
      --ngd-box-selection-border-color: #2563eb;
      --ngd-box-selection-background: rgba(37, 99, 235, 0.12);
      --ngd-background-dot-color: rgba(15, 23, 42, 0.35);
    }

    :host ::ng-deep ng-diagram-base-edge path {
      stroke-width: 2.4px;
    }

    :host ::ng-deep ng-diagram-base-edge.selected path {
      stroke: #1d4ed8;
    }

    @media (max-width: 1279px) {
      :host {
        height: 380px;
      }
    }

    @media (max-width: 640px) {
      :host {
        height: 340px;
      }
    }
  `]
})
export class WorkflowDiagramComponent {
  private injector = inject(Injector);
  private diagramService = inject(WorkflowDiagramService);

  /** Raw stats data from backend — when set, triggers model rebuild */
  stats = input<Record<string, any> | null>(null);
  config = input<any>({});

  selectionEnded = output<SelectionGestureEndedEvent>();

  /** Start with an empty model so ng-diagram always has something to render */
  diagramModel = signal<any>(initializeModel());

  /** Register the custom workflow node template */
  nodeTemplateMap = new NgDiagramNodeTemplateMap([
    ['workflow-state', WorkflowNodeComponent]
  ]);

  constructor() {
    effect(() => {
      const s = this.stats();
      if (s && Object.keys(s).length > 0) {
        untracked(() => {
          this.diagramModel.set(
            this.diagramService.buildModel(s, this.injector)
          );
        });
      }
    });
  }

  onSelectionEnded(event: SelectionGestureEndedEvent) {
    this.selectionEnded.emit(event);
  }
}
