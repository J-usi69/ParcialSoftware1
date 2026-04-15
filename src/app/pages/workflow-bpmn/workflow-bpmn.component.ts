import {
  Component, ElementRef, ViewChild, AfterViewInit, OnDestroy,
  inject, signal, ViewEncapsulation, computed
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgClass } from '@angular/common';
import { Observable, Subscription } from 'rxjs';
import { WorkflowDepartamentalService } from '../../api/api/workflowDepartamental.service';
import { ApiResponseListSolicitudResponse } from '../../api/model/apiResponseListSolicitudResponse';
import { SolicitudResponse } from '../../api/model/solicitudResponse';
import { AuthService, UserContext } from '../../auth/auth.service';
import { WorkflowSupportService } from '../../workflow/workflow-support.service';
import { BpmnExportService } from './bpmn-export.service';

// ─── Initial BPMN XML for the Workflow State Machine ─────────────────────────
const WORKFLOW_BPMN_XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn2:definitions
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:bpmn2="http://www.omg.org/spec/BPMN/20100524/MODEL"
  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
  xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
  xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
  id="WorkflowDiagram"
  targetNamespace="http://workflow.com/bpmn">

  <bpmn2:process id="WorkflowDepartamental" name="Workflow Departamental" isExecutable="false">

    <bpmn2:startEvent id="Start_1" name="Solicitante&#10;Inicia Trámite">
      <bpmn2:outgoing>Flow_1</bpmn2:outgoing>
    </bpmn2:startEvent>

    <bpmn2:userTask id="Task_PENDIENTE" name="PENDIENTE&#10;(En Cola General de&#10;Departamento)">
      <bpmn2:incoming>Flow_1</bpmn2:incoming>
      <bpmn2:outgoing>Flow_2</bpmn2:outgoing>
    </bpmn2:userTask>

    <bpmn2:userTask id="Task_REVISION" name="EN REVISIÓN&#10;(Analizado por&#10;Revisor Asignado)">
      <bpmn2:incoming>Flow_2</bpmn2:incoming>
      <bpmn2:outgoing>Flow_3</bpmn2:outgoing>
    </bpmn2:userTask>

    <bpmn2:exclusiveGateway id="Gateway_Decision" name="Validación Final&#10;(Revisor/Admin)">
      <bpmn2:incoming>Flow_3</bpmn2:incoming>
      <bpmn2:outgoing>Flow_Aprobado</bpmn2:outgoing>
      <bpmn2:outgoing>Flow_Rechazado</bpmn2:outgoing>
    </bpmn2:exclusiveGateway>

    <bpmn2:endEvent id="End_APROBADO" name="APROBADO&#10;(Flujo Terminado)">
      <bpmn2:incoming>Flow_Aprobado</bpmn2:incoming>
      <bpmn2:terminateEventDefinition id="TermEv_1"/>
    </bpmn2:endEvent>

    <bpmn2:endEvent id="End_RECHAZADO" name="RECHAZADO&#10;(Flujo Descartado)">
      <bpmn2:incoming>Flow_Rechazado</bpmn2:incoming>
    </bpmn2:endEvent>

    <bpmn2:sequenceFlow id="Flow_1" name="Notificación" sourceRef="Start_1" targetRef="Task_PENDIENTE"/>
    <bpmn2:sequenceFlow id="Flow_2" name="Auto-Asignación&#10;o Derivación" sourceRef="Task_PENDIENTE" targetRef="Task_REVISION"/>
    <bpmn2:sequenceFlow id="Flow_3" sourceRef="Task_REVISION" targetRef="Gateway_Decision"/>
    <bpmn2:sequenceFlow id="Flow_Aprobado" name="Cumple Requisitos" sourceRef="Gateway_Decision" targetRef="End_APROBADO"/>
    <bpmn2:sequenceFlow id="Flow_Rechazado" name="No Cumple" sourceRef="Gateway_Decision" targetRef="End_RECHAZADO"/>

  </bpmn2:process>

  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="WorkflowDepartamental">

      <bpmndi:BPMNShape id="Shape_Start_1" bpmnElement="Start_1">
        <dc:Bounds x="162" y="292" width="36" height="36"/>
        <bpmndi:BPMNLabel><dc:Bounds x="147" y="335" width="67" height="27"/></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>

      <bpmndi:BPMNShape id="Shape_PENDIENTE" bpmnElement="Task_PENDIENTE">
        <dc:Bounds x="260" y="270" width="160" height="80"/>
      </bpmndi:BPMNShape>

      <bpmndi:BPMNShape id="Shape_REVISION" bpmnElement="Task_REVISION">
        <dc:Bounds x="490" y="270" width="160" height="80"/>
      </bpmndi:BPMNShape>

      <bpmndi:BPMNShape id="Shape_Gateway" bpmnElement="Gateway_Decision" isMarkerVisible="true">
        <dc:Bounds x="715" y="285" width="50" height="50"/>
        <bpmndi:BPMNLabel><dc:Bounds x="699" y="342" width="82" height="27"/></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>

      <bpmndi:BPMNShape id="Shape_APROBADO" bpmnElement="End_APROBADO">
        <dc:Bounds x="842" y="202" width="36" height="36"/>
        <bpmndi:BPMNLabel><dc:Bounds x="829" y="245" width="62" height="14"/></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>

      <bpmndi:BPMNShape id="Shape_RECHAZADO" bpmnElement="End_RECHAZADO">
        <dc:Bounds x="842" y="382" width="36" height="36"/>
        <bpmndi:BPMNLabel><dc:Bounds x="826" y="425" width="69" height="14"/></bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>

      <bpmndi:BPMNEdge id="Edge_Flow_1" bpmnElement="Flow_1">
        <di:waypoint x="198" y="310"/>
        <di:waypoint x="260" y="310"/>
        <bpmndi:BPMNLabel><dc:Bounds x="198" y="292" width="60" height="14"/></bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>

      <bpmndi:BPMNEdge id="Edge_Flow_2" bpmnElement="Flow_2">
        <di:waypoint x="420" y="310"/>
        <di:waypoint x="490" y="310"/>
        <bpmndi:BPMNLabel><dc:Bounds x="421" y="275" width="80" height="27"/></bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>

      <bpmndi:BPMNEdge id="Edge_Flow_3" bpmnElement="Flow_3">
        <di:waypoint x="650" y="310"/>
        <di:waypoint x="715" y="310"/>
      </bpmndi:BPMNEdge>

      <bpmndi:BPMNEdge id="Edge_Flow_Aprobado" bpmnElement="Flow_Aprobado">
        <di:waypoint x="740" y="285"/>
        <di:waypoint x="740" y="220"/>
        <di:waypoint x="842" y="220"/>
        <bpmndi:BPMNLabel><dc:Bounds x="745" y="245" width="85" height="14"/></bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>

      <bpmndi:BPMNEdge id="Edge_Flow_Rechazado" bpmnElement="Flow_Rechazado">
        <di:waypoint x="740" y="335"/>
        <di:waypoint x="740" y="400"/>
        <di:waypoint x="842" y="400"/>
        <bpmndi:BPMNLabel><dc:Bounds x="745" y="360" width="85" height="14"/></bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>

    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn2:definitions>`;

type EstadoWorkflow = 'PENDIENTE' | 'EN_REVISION' | 'APROBADO' | 'RECHAZADO';

interface KpiCard {
  label: string;
  estado: EstadoWorkflow;
  count: number;
  bg: string;
}

@Component({
  selector: 'app-workflow-bpmn',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [RouterLink, NgClass],
  styles: [`
    :host { display: block; width: 100%; height: 100%; }

    .bpmn-canvas-host {
      width: 100%;
      height: 100%;
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, #ffffff 0%, #f8fafc 100%);
    }

    .collaborator-cursor {
      position: absolute;
      pointer-events: none;
      z-index: 1000;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      transition: transform 0.1s linear;
    }
    .collaborator-cursor svg {
      width: 16px;
      height: 16px;
      fill: #0f766e;
      stroke: white;
      stroke-width: 1.5px;
      transform: rotate(-25deg);
    }
    .collaborator-cursor .cursor-label {
      background: #0f766e;
      color: white;
      font-size: 9px;
      font-weight: 900;
      font-family: monospace;
      padding: 2px 6px;
      border: 1px solid white;
      white-space: nowrap;
      margin-left: 8px;
    }

    .bpmn-overlay-counter {
      background: #e2e8f0;
      color: var(--theme-border-text-color);
      font-family: 'Courier New', monospace;
      font-size: 11px;
      font-weight: 900;
      padding: 3px 8px;
      border: 2px solid #475569;
      box-shadow: 2px 2px 0 0 #334155;
      white-space: nowrap;
      pointer-events: none;
      letter-spacing: 1px;
    }
    .bpmn-overlay-counter.has-items {
      background: #d1fae5;
      border-color: var(--theme-primary-color);
      color: #065f46;
      box-shadow: 2px 2px 0 0 #047857;
    }
    .bpmn-overlay-counter.estado-pendiente.has-items {
      background: #fef3c7;
      border-color: #f59e0b;
      color: #92400e;
      box-shadow: 2px 2px 0 0 #b45309;
    }
    .bpmn-overlay-counter.estado-en-revision.has-items {
      background: #dbeafe;
      border-color: #3b82f6;
      color: #1e3a8a;
      box-shadow: 2px 2px 0 0 #1d4ed8;
    }
    .bpmn-overlay-counter.estado-rechazado.has-items {
      background: #fee2e2;
      border-color: #ef4444;
      box-shadow: 2px 2px 0 0 #b91c1c;
      color: #7f1d1d;
    }
    .bpmn-overlay-counter.estado-aprobado.has-items {
      background: #dcfce7;
      border-color: #22c55e;
      color: #166534;
      box-shadow: 2px 2px 0 0 #15803d;
    }

    .bpmn-canvas-host .djs-parent {
      --element-hover-outline-fill-color: #0f766e;
      --element-selected-outline-stroke-color: #0f766e;
      --element-selected-outline-secondary-stroke-color: #0f766e;
    }

    /* bpmn-js hover/selection tuning: avoid thick black outlines on nodes/flows */
    .djs-element .djs-outline,
    .djs-label .djs-outline {
      stroke: transparent !important;
      fill: none !important;
    }

    .djs-connection .djs-outline,
    .djs-connection .djs-selection-outline,
    .djs-connection.hover .djs-outline,
    .djs-connection.selected .djs-outline,
    .djs-connection.hover .djs-selection-outline,
    .djs-connection.selected .djs-selection-outline {
      display: none !important;
      stroke: transparent !important;
      fill: none !important;
    }

    .djs-element.hover .djs-outline,
    .djs-element.selected .djs-outline {
      stroke: #0f766e !important;
      stroke-width: 1.5px !important;
      stroke-opacity: 0.45 !important;
    }

    .djs-connection .djs-visual > path:first-of-type {
      stroke: #475569 !important;
      stroke-width: 2px !important;
      stroke-opacity: 0.9 !important;
    }

    .djs-connection.hover .djs-visual > path:first-of-type,
    .djs-connection.selected .djs-visual > path:first-of-type {
      stroke: #0f766e !important;
      stroke-width: 2px !important;
      stroke-opacity: 0.95 !important;
    }

    .djs-connection .djs-visual > path:not(.djs-hit):not(:first-of-type),
    .djs-connection.hover .djs-visual > path:not(.djs-hit):not(:first-of-type),
    .djs-connection.selected .djs-visual > path:not(.djs-hit):not(:first-of-type) {
      stroke: transparent !important;
      fill: none !important;
    }

    .djs-connection .djs-hit,
    .djs-connection.hover .djs-hit,
    .djs-connection.selected .djs-hit {
      stroke: transparent !important;
      stroke-opacity: 0 !important;
      fill: none !important;
    }

    .djs-element.hover .djs-visual text,
    .djs-element.selected .djs-visual text,
    .djs-connection.hover .djs-visual text,
    .djs-connection.selected .djs-visual text,
    .djs-label.hover .djs-visual text,
    .djs-label.selected .djs-visual text {
      fill: #334155 !important;
      stroke: none !important;
    }

    .djs-element.workflow-highlighted-node .djs-visual > :nth-child(1) {
      stroke: #0f766e !important;
      stroke-width: 2.5px !important;
    }
  `],
  template: `
    <div class="flex flex-col" style="height: calc(100vh - 3.5rem)">

      <!-- Toolbar -->
      <div class="flex items-center gap-2 px-4 py-2 border-b-2 border-slate-900 bg-white shrink-0 flex-wrap">
        <div class="flex items-center gap-3 mr-auto">
          <div class="h-5 w-5 bg-emerald-500 border-2 border-slate-900 shadow-[2px_2px_0_0_var(--theme-border-text-color)]"></div>
          <h2 class="text-sm font-black uppercase tracking-widest text-slate-900">WORKFLOW_BPMN</h2>
          <span class="text-[9px] font-mono font-bold bg-emerald-50 border border-emerald-500 text-emerald-700 px-2 py-0.5 uppercase">BPMN-JS MODELER</span>
          @if (lastSyncLabel()) {
            <span class="text-[9px] font-mono font-bold text-slate-500 uppercase">Sync {{ lastSyncLabel() }}</span>
          }
        </div>

        @if (authService.currentUser()?.rol === 'ADMINISTRADOR') {
          <button (click)="guardarDiagrama()" [disabled]="saving()"
            class="border-2 border-slate-900 bg-blue-400 hover:bg-blue-500 px-3 py-1.5 text-[10px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-colors disabled:opacity-60 flex items-center gap-1.5">
            @if (saving()) {
              <span class="h-2 w-2 bg-slate-900 animate-pulse inline-block"></span>
            }
            GUARDAR (BD)
          </button>
        }
        <!-- Export Menu Box -->
        <div class="relative ml-auto flex items-center shrink-0">
          <button (click)="exportMenuOpen.set(!exportMenuOpen())" class="border-2 border-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-[10px] font-black uppercase font-mono shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-colors flex items-center gap-1">
            EXPORTAR ▾
          </button>
          
          @if (exportMenuOpen()) {
            <div class="absolute right-0 top-full mt-1 w-32 bg-white border-2 border-slate-900 shadow-[4px_4px_0_0_var(--theme-border-text-color)] flex flex-col z-50">
              <button (click)="exportPDF()" class="px-3 py-2 text-[10px] font-black uppercase font-mono text-left hover:bg-emerald-100 hover:text-emerald-900 border-b-2 border-slate-900 transition-colors">
                📥 REPORTE PDF
              </button>
              <button (click)="exportSVG()" class="px-3 py-2 text-[10px] font-black uppercase font-mono text-left hover:bg-slate-100 transition-colors border-b-2 border-slate-900">
                🖼️ IMAGEN SVG
              </button>
              <button (click)="exportXML()" class="px-3 py-2 text-[10px] font-black uppercase font-mono text-left hover:bg-slate-100 transition-colors">
                📄 CÓDIGO XML
              </button>
            </div>
          }
        </div>

        <button (click)="zoomFit()" class="ml-2 border-2 border-slate-900 px-3 py-1.5 text-[10px] font-black uppercase font-mono hover:bg-slate-100 shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-colors">
          FIT
        </button>
        <button [routerLink]="['/']" class="border-2 border-slate-900 px-3 py-1.5 text-[10px] font-black uppercase font-mono hover:bg-slate-100 shadow-[2px_2px_0_0_#ef4444] transition-colors">
          VOLVER
        </button>
      </div>

      <!-- Collaboration status bar -->
      <div class="flex items-center gap-4 px-4 py-1.5 bg-slate-50 border-b border-slate-200 text-[9px] font-mono font-black uppercase tracking-wider shrink-0">
        <span class="flex items-center gap-1.5">
          <span class="h-2 w-2" [class]="sseConnected() ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'"></span>
          {{ sseConnected() ? 'LIVE' : 'OFFLINE' }}
        </span>
        @if (diagramVersion()) {
          <span class="text-slate-500">VERSION: <span class="text-slate-900">{{ diagramVersion() }}</span></span>
        }
        @if (lastEditor()) {
          <span class="text-slate-500">ULTIMO EDIT: <span class="text-emerald-700">{{ lastEditor() }}</span></span>
        }
        @if (saveMessage()) {
          <span class="ml-auto" [class]="saveMessage().startsWith('Error') ? 'text-red-600' : 'text-emerald-600'">{{ saveMessage() }}</span>
        }
      </div>

      <!-- Main area: BPMN canvas + right panel -->
      <div class="flex flex-1 overflow-hidden">

        <!-- BPMN Canvas -->
        <div class="flex-1 relative overflow-hidden" (mousemove)="onMouseMove($event)">
          <div class="bpmn-canvas-host" #bpmnContainer></div>
          
          <!-- Live Cursors -->
          @for (c of collaboratorsList(); track c.username) {
            <div class="collaborator-cursor" [style.transform]="'translate(' + c.x + 'px, ' + c.y + 'px)'">
              <svg viewBox="0 0 16 16"><path d="M0,0 l15,6 l-7,2 l-2,7 z"/></svg>
              <div class="cursor-label">{{ c.name }} <span class="opacity-75 font-normal ml-0.5">/ {{ c.rol }} ({{ c.depto }})</span></div>
            </div>
          }
        </div>

        <!-- Right Info Panel -->
        <div style="width: 320px;" class="border-l-2 border-slate-900 bg-white flex flex-col overflow-hidden shrink-0">

          <!-- Panel Header -->
          <div class="px-4 py-3 border-b-2 border-slate-900 bg-slate-900 shrink-0">
            <p class="text-[10px] font-mono font-black uppercase tracking-widest text-emerald-400">ESTADO DEL SISTEMA</p>
          </div>

          @if (errorMessage()) {
            <div class="px-3 py-2 border-b border-red-200 bg-red-50 text-[10px] font-mono font-bold text-red-700 shrink-0">
              {{ errorMessage() }}
            </div>
          }

          <!-- KPI Cards -->
          <div class="p-3 grid grid-cols-2 gap-2 border-b-2 border-slate-200 shrink-0">
            @for (kpi of kpis(); track kpi.label) {
              <div class="border-2 p-2 shadow-[2px_2px_0_0_var(--theme-border-text-color)] cursor-pointer hover:-translate-y-px hover:shadow-[3px_3px_0_0_var(--theme-border-text-color)] transition-all"
                   [ngClass]="[kpi.bg, activeFilter() === kpi.estado ? 'ring-2 ring-emerald-600 border-emerald-700' : 'border-slate-900']"
                   (click)="filterByEstado(kpi.estado)">
                <p class="text-[8px] font-mono font-black uppercase tracking-wider text-slate-600">{{ kpi.label }}</p>
                <p class="text-2xl font-black text-slate-900 mt-0.5">{{ kpi.count }}</p>
              </div>
            }
          </div>

          <!-- Filtered Ticket List -->
          <div class="flex-1 overflow-y-auto" style="min-height: 0;">
            <div class="px-3 py-2 border-b border-slate-100 sticky top-0 bg-slate-50 flex items-center justify-between">
              <span class="text-[9px] font-mono font-black uppercase tracking-wider text-slate-500">
                {{ activeFilter() ? activeFilter() + ' (' + filteredTickets().length + ')' : 'TODAS LAS TAREAS' }}
              </span>
              @if (activeFilter()) {
                <button (click)="clearFilter()" class="text-[9px] text-red-500 font-mono font-black hover:underline">✕ LIMPIAR</button>
              }
            </div>

            @for (ticket of filteredTickets(); track ticket.id) {
              <div class="px-3 py-2 border-b border-slate-100 hover:bg-slate-50 transition-colors">
                <div class="flex items-center justify-between gap-1 mb-1">
                  <span class="text-[9px] font-mono font-black text-emerald-600">{{ ticket.codigoSeguimiento || 'SIN-CODIGO' }}</span>
                  <span class="text-[8px] font-mono uppercase px-1 border"
                        [ngClass]="prioridadClass(ticket.prioridad)">{{ ticket.prioridad || 'MEDIA' }}</span>
                </div>
                <p class="text-[10px] font-black text-slate-900 leading-tight line-clamp-2">{{ ticket.titulo || 'Sin titulo' }}</p>
                <p class="text-[9px] text-slate-400 font-mono mt-0.5">{{ ticket.departamentoActual || 'Sin departamento' }}</p>
              </div>
            } @empty {
              <div class="p-6 text-center">
                <p class="text-[9px] font-mono text-slate-400 uppercase tracking-wider">No hay solicitudes en este estado</p>
              </div>
            }
          </div>
        </div>

      </div>
    </div>
  `
})
export class WorkflowBpmnComponent implements AfterViewInit, OnDestroy {
  @ViewChild('bpmnContainer', { static: true }) bpmnContainer!: ElementRef;

  private readonly workflowApi = inject(WorkflowDepartamentalService);
  public readonly authService = inject(AuthService);
  private readonly supportService = inject(WorkflowSupportService);
  private readonly exportService = inject(BpmnExportService);

  private modeler: any = null;
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private sseSubscription: Subscription | null = null;
  private sseCloseFn: (() => void) | null = null;

  // Collaboration State
  collaborators = signal<Record<string, { username: string, x: number; y: number; name: string; rol: string; depto: string; lastSeen: number }>>({});
  collaboratorsList = computed(() => Object.values(this.collaborators()));
  private isImporting = false;
  private lastMouseBroadcast = 0;
  private currentUsername = '';
  private purgeTimer: any;

  private readonly markerClass = 'workflow-highlighted-node';
  private readonly estadoElementoMap: Record<EstadoWorkflow, string> = {
    PENDIENTE: 'Task_PENDIENTE',
    EN_REVISION: 'Task_REVISION',
    APROBADO: 'End_APROBADO',
    RECHAZADO: 'End_RECHAZADO',
  };

  private readonly prioridadPeso: Record<string, number> = {
    URGENTE: 0,
    ALTA: 1,
    MEDIA: 2,
    BAJA: 3,
  };

  loading = signal(false);
  saving = signal(false);
  errorMessage = signal('');
  lastSyncLabel = signal('');
  saveMessage = signal('');
  exportMenuOpen = signal(false);

  sseConnected = signal(false);
  diagramVersion = signal(0);
  lastEditor = signal('');

  allTickets = signal<SolicitudResponse[]>([]);
  activeFilter = signal<EstadoWorkflow | ''>('');
  filteredTickets = signal<SolicitudResponse[]>([]);

  kpis = signal<KpiCard[]>([
    { label: 'PENDIENTE', estado: 'PENDIENTE', count: 0, bg: 'bg-amber-50' },
    { label: 'EN REVISION', estado: 'EN_REVISION', count: 0, bg: 'bg-blue-50' },
    { label: 'APROBADO', estado: 'APROBADO', count: 0, bg: 'bg-emerald-50' },
    { label: 'RECHAZADO', estado: 'RECHAZADO', count: 0, bg: 'bg-red-50' },
  ]);

  async ngAfterViewInit() {
    try {
      const { default: BpmnModeler } = await import('bpmn-js/lib/Modeler');
      this.modeler = new BpmnModeler({
        container: this.bpmnContainer.nativeElement,
      });

      this.currentUsername = this.authService.currentUser()?.username || '';
      const isAdminOrRevisor = this.authService.currentUser()?.rol === 'ADMINISTRADOR' || this.authService.currentUser()?.rol === 'REVISOR';

      this.modeler.get('eventBus').on('commandStack.changed', async () => {
        if (this.isImporting || !isAdminOrRevisor) return;
        try {
          const { xml } = await this.modeler.saveXML({ format: true });
          this.supportService.emitirEventoColaborativo('XML_UPDATE', { xml, username: this.currentUsername }).subscribe({error: () => {}});
        } catch {}
      });

      await this.cargarDiagramaDesdeBackend();
      this.zoomFit();

      this.loadLiveData();
      this.iniciarSSE();
      this.refreshTimer = setInterval(() => this.loadLiveData(true), 30000);

      this.purgeTimer = setInterval(() => {
        const now = Date.now();
        this.collaborators.update(prev => {
           let changed = false;
           const next = { ...prev };
           for (const key of Object.keys(next)) {
             if (now - next[key].lastSeen > 4000) { delete next[key]; changed = true; }
           }
           return changed ? next : prev;
        });
      }, 2000);
    } catch (err) {
      console.error('Error loading BPMN', err);
      this.errorMessage.set('No fue posible inicializar el diagrama BPMN.');
    }
  }

  ngOnDestroy() {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    if (this.purgeTimer) clearInterval(this.purgeTimer);
    this.sseSubscription?.unsubscribe();
    this.sseCloseFn?.();
    this.modeler?.destroy();
  }

  // ─── Persistence ───────────────────────────────────────────────────────

  private async cargarDiagramaDesdeBackend() {
    try {
      const diagrama = await new Promise<any>((resolve, reject) => {
        this.supportService.cargarDiagramaBpmn().subscribe({
          next: (d) => resolve(d),
          error: (e) => reject(e)
        });
      });

      if (diagrama?.xml) {
        await this.modeler.importXML(diagrama.xml);
        this.diagramVersion.set(diagrama.version || 0);
        this.lastEditor.set(diagrama.editadoPor || '');
      } else {
        await this.modeler.importXML(WORKFLOW_BPMN_XML);
      }
    } catch {
      await this.modeler.importXML(WORKFLOW_BPMN_XML);
    }
  }

  async guardarDiagrama() {
    if (!this.modeler || this.saving()) return;

    this.saving.set(true);
    this.saveMessage.set('');

    try {
      const { xml } = await this.modeler.saveXML({ format: true });

      this.supportService.guardarDiagramaBpmn(xml, 'Guardado desde editor BPMN').subscribe({
        next: (res) => {
          this.saving.set(false);
          this.diagramVersion.set(res.version);
          this.lastEditor.set(res.editadoPor);
          this.saveMessage.set('Guardado v' + res.version);
          setTimeout(() => this.saveMessage.set(''), 4000);
        },
        error: (err) => {
          this.saving.set(false);
          this.saveMessage.set('Error al guardar: ' + this.extraerMensajeError(err));
        }
      });
    } catch (e) {
      this.saving.set(false);
      this.saveMessage.set('Error al exportar XML');
    }
  }

  // ─── SSE Real-Time ─────────────────────────────────────────────────────

  private iniciarSSE() {
    try {
      const { events$, close } = this.supportService.suscribirEventosBpmn();
      this.sseCloseFn = close;

      this.sseSubscription = events$.subscribe({
        next: (event) => {
          if (event.type === 'CONNECTED') {
            this.sseConnected.set(true);
            if (event.data?.version) {
              this.diagramVersion.set(event.data.version);
            }
          }

          if (event.type === 'DIAGRAM_UPDATED') {
            const editor = event.data?.editadoPor || 'desconocido';

            this.diagramVersion.set(event.data?.version || 0);
            this.lastEditor.set(editor);

            if (editor !== this.currentUsername) {
              this.saveMessage.set(editor.toUpperCase() + ' guardó el diagrama — recargando...');
              this.recargarDiagramaDesdeBackend();
            }
          }

          if (event.type === 'COLABORACION') {
            const data = event.data?.evento;
            const evtUser = event.data?.usuario;
            if (evtUser === this.currentUsername) return; // Ignore own events

            if (data?.tipo === 'CURSOR') {
              const p = data.payload;
              this.collaborators.update(prev => ({
                ...prev,
                [evtUser]: { username: evtUser, x: p.x, y: p.y, name: p.nombreCompleto, rol: p.rol, depto: p.depto, lastSeen: Date.now() }
              }));
            }

            if (data?.tipo === 'XML_UPDATE') {
              const p = data.payload;
              if (p.xml && this.modeler) {
                this.isImporting = true;
                const canvas = this.modeler.get('canvas');
                const viewbox = canvas.viewbox(); // Save current zoom/pan state

                this.modeler.importXML(p.xml).then(() => {
                  canvas.viewbox(viewbox); // Restore zoom/pan state
                  this.isImporting = false;
                  
                  // Restore overlays since importXML clears them
                  const conteo = this.conteoPorEstado(this.allTickets());
                  this.updateOverlays(conteo);
                }).catch(() => { this.isImporting = false; });
              }
            }
          }
        },
        error: () => {
          this.sseConnected.set(false);
          setTimeout(() => this.iniciarSSE(), 10000);
        }
      });
    } catch {
      this.sseConnected.set(false);
    }
  }

  private async recargarDiagramaDesdeBackend() {
    try {
      const diagrama = await new Promise<any>((resolve, reject) => {
        this.supportService.cargarDiagramaBpmn().subscribe({
          next: (d) => resolve(d),
          error: (e) => reject(e)
        });
      });

      if (diagrama?.xml && this.modeler) {
        await this.modeler.importXML(diagrama.xml);
        this.zoomFit();
        this.diagramVersion.set(diagrama.version || 0);
        this.lastEditor.set(diagrama.editadoPor || '');
        setTimeout(() => this.saveMessage.set(''), 3000);

        const conteo = this.conteoPorEstado(this.allTickets());
        this.updateOverlays(conteo);
      }
    } catch (e) {
      console.error('[BPMN] Error al recargar diagrama', e);
    }
  }

  onMouseMove(e: MouseEvent) {
    if (!this.sseConnected()) return;
    const now = Date.now();
    if (now - this.lastMouseBroadcast > 100) {
      this.lastMouseBroadcast = now;
      const user = this.authService.currentUser();
      if (!user) return;

      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      this.supportService.emitirEventoColaborativo('CURSOR', {
        x, y,
        nombreCompleto: user.nombreCompleto || user.username,
        rol: user.rol,
        depto: user.departamento || 'Sin Depto'
      }).subscribe({ error: () => {} });
    }
  }

  // ─── Data ──────────────────────────────────────────────────────────────

  loadLiveData(fromAutoRefresh = false) {
    const user = this.authService.currentUser();
    if (!user) {
      this.errorMessage.set('No hay sesion activa para cargar solicitudes.');
      this.loading.set(false);
      return;
    }

    if (user.rol === 'REVISOR' && (!user.departamento || user.departamento === 'Sin Departamento')) {
      this.errorMessage.set('El usuario revisor debe tener un departamento configurado.');
      this.loading.set(false);
      return;
    }

    if (!fromAutoRefresh) {
      this.loading.set(true);
    }

    this.obtenerSolicitudesPorRol(user).subscribe({
      next: (res) => {
        this.loading.set(false);
        const tickets = this.ordenarTickets(res.datos ?? []);
        const conteo = this.conteoPorEstado(tickets);

        this.allTickets.set(tickets);
        this.updateKpis(conteo);
        this.applyCurrentFilter();
        this.updateOverlays(conteo);
        this.lastSyncLabel.set(this.formatearHora(new Date()));
        this.errorMessage.set('');
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(this.extraerMensajeError(err));
      }
    });
  }

  private obtenerSolicitudesPorRol(user: UserContext): Observable<ApiResponseListSolicitudResponse> {
    if (user.rol === 'SOLICITANTE') {
      return this.workflowApi.listarPorUsuario(user.username);
    }
    if (user.rol === 'REVISOR') {
      return this.workflowApi.listarPorDepartamento(user.departamento);
    }
    return this.workflowApi.listarTodas();
  }

  private ordenarTickets(tickets: SolicitudResponse[]): SolicitudResponse[] {
    return [...tickets].sort((a, b) => {
      const pa = this.prioridadPeso[a.prioridad ?? 'MEDIA'] ?? 99;
      const pb = this.prioridadPeso[b.prioridad ?? 'MEDIA'] ?? 99;
      if (pa !== pb) return pa - pb;

      const fa = this.obtenerTimestamp(a);
      const fb = this.obtenerTimestamp(b);
      if (fa !== fb) return fb - fa;

      return (a.codigoSeguimiento ?? '').localeCompare(b.codigoSeguimiento ?? '');
    });
  }

  private obtenerTimestamp(ticket: SolicitudResponse): number {
    const base = ticket.fechaActualizacion ?? ticket.fechaCreacion;
    if (!base) return 0;
    const time = Date.parse(base);
    return Number.isNaN(time) ? 0 : time;
  }

  private conteoPorEstado(tickets: SolicitudResponse[]): Record<EstadoWorkflow, number> {
    const conteo: Record<EstadoWorkflow, number> = {
      PENDIENTE: 0, EN_REVISION: 0, APROBADO: 0, RECHAZADO: 0,
    };
    for (const ticket of tickets) {
      const estado = ticket.estado as EstadoWorkflow | undefined;
      if (estado && estado in conteo) conteo[estado] += 1;
    }
    return conteo;
  }

  private updateKpis(conteo: Record<EstadoWorkflow, number>) {
    this.kpis.update(current => current.map(k => ({ ...k, count: conteo[k.estado] })));
  }

  private updateOverlays(conteo: Record<EstadoWorkflow, number>) {
    if (!this.modeler) return;

    const overlays = this.modeler.get('overlays');
    overlays.clear();

    const estados = Object.keys(this.estadoElementoMap) as EstadoWorkflow[];
    for (const estado of estados) {
      const elementId = this.estadoElementoMap[estado];
      const count = conteo[estado];
      const classEstado = estado.toLowerCase().replace('_', '-');

      const div = document.createElement('div');
      div.className = `bpmn-overlay-counter estado-${classEstado}${count > 0 ? ' has-items' : ''}`;
      div.textContent = `${count} SOLICITUD${count !== 1 ? 'ES' : ''}`;

      try {
        overlays.add(elementId, { position: { top: -28, left: 0 }, html: div });
      } catch { /* element might not exist */ }
    }
  }

  // ─── Filter ────────────────────────────────────────────────────────────
  filterByEstado(estado: EstadoWorkflow) {
    this.activeFilter.set(estado);
    this.applyCurrentFilter();
    this.highlightElement(estado);
  }

  clearFilter() {
    this.activeFilter.set('');
    this.filteredTickets.set(this.allTickets());
    this.highlightElement();
  }

  private applyCurrentFilter() {
    const filter = this.activeFilter();
    if (!filter) {
      this.filteredTickets.set(this.allTickets());
    } else {
      this.filteredTickets.set(this.allTickets().filter((t) => t.estado === filter));
    }
  }

  private highlightElement(estado?: EstadoWorkflow) {
    if (!this.modeler) return;
    try {
      const canvas = this.modeler.get('canvas');
      const elementRegistry = this.modeler.get('elementRegistry');

      for (const id of Object.values(this.estadoElementoMap)) {
        canvas.removeMarker(id, this.markerClass);
      }

      if (!estado) return;

      const elementId = this.estadoElementoMap[estado];
      const el = elementRegistry.get(elementId);
      if (el) {
        canvas.addMarker(elementId, this.markerClass);
        canvas.scrollToElement(el);
      }
    } catch { /* ignore */ }
  }

  // ─── Diagram Actions ───────────────────────────────────────────────────
  zoomFit() {
    if (!this.modeler) return;
    this.modeler.get('canvas').zoom('fit-viewport', 'auto');
  }

  async exportPDF() {
    this.exportMenuOpen.set(false);
    this.zoomFit();
    
    // A tiny timeout for the zooming animation to catch up
    setTimeout(async () => {
      if (!this.modeler) return;
      try {
        const { svg } = await this.modeler.saveSVG();
        this.exportService.generarPdf(svg, {
          version: this.diagramVersion(),
          total: this.allTickets().length,
          kpis: this.kpis().map(k => ({ label: k.label, count: k.count }))
        });
      } catch (err) {
        console.error('BPMN export error:', err);
      }
    }, 300);
  }

  async exportSVG() {
    this.exportMenuOpen.set(false);
    if (!this.modeler) return;
    try {
      const { svg } = await this.modeler.saveSVG();
      this.downloadBlob(svg, 'workflow-bpmn.svg', 'image/svg+xml');
    } catch (e) { console.error(e); }
  }

  async exportXML() {
    this.exportMenuOpen.set(false);
    if (!this.modeler) return;
    try {
      const { xml } = await this.modeler.saveXML({ format: true });
      this.downloadBlob(xml, 'workflow-bpmn.xml', 'application/xml');
    } catch (e) { console.error(e); }
  }

  private downloadBlob(content: string, filename: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // ─── Helpers ───────────────────────────────────────────────────────────
  prioridadClass(prioridad?: string): string {
    const map: Record<string, string> = {
      URGENTE: 'border-red-500 text-red-700 bg-red-50',
      ALTA:    'border-orange-500 text-orange-700 bg-orange-50',
      MEDIA:   'border-amber-500 text-amber-700 bg-amber-50',
      BAJA:    'border-slate-400 text-slate-600 bg-slate-50',
    };
    return map[prioridad ?? ''] ?? 'border-slate-400 text-slate-600 bg-slate-50';
  }

  private formatearHora(date: Date): string {
    return new Intl.DateTimeFormat('es-ES', {
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).format(date);
  }

  private extraerMensajeError(error: any): string {
    if (error?.error?.mensaje && typeof error.error.mensaje === 'string') return error.error.mensaje;
    if (typeof error?.error === 'string' && error.error.trim()) return error.error;
    if (typeof error?.message === 'string' && error.message.trim()) return error.message;
    return 'No fue posible sincronizar las solicitudes.';
  }
}

