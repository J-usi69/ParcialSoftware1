import {
  Component, Input, Output, EventEmitter,
  ChangeDetectionStrategy
} from '@angular/core';
import { NgClass } from '@angular/common';

export interface NodeData {
  id: string;
  codigo: string;
  titulo: string;
  estado: string;
  prioridad: string;
  usuarioCreador: string;
  usuarioAsignado: string | null;
  departamento: string;
  estadoSla?: string | null;
  minutosRestantesSla?: number | null;
  fechaActualizacion?: string | null;
}

const ESTADO_COLORS: Record<string, string> = {
  PENDIENTE:   'border-amber-500 bg-amber-50',
  EN_REVISION: 'border-blue-500 bg-blue-50',
  APROBADO:    'border-emerald-500 bg-emerald-50',
  RECHAZADO:   'border-red-500 bg-red-50',
};

const PRIORIDAD_COLORS: Record<string, string> = {
  URGENTE: 'bg-red-600 text-white',
  ALTA:    'bg-orange-500 text-white',
  MEDIA:   'bg-amber-400 text-slate-900',
  BAJA:    'bg-slate-200 text-slate-700',
};

@Component({
  selector: 'app-workflow-node',
  standalone: true,
  imports: [NgClass],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="group node-card w-full h-full flex flex-col border-2 bg-white shadow-[4px_4px_0_0_var(--theme-border-text-color)] overflow-hidden select-none cursor-pointer transition-all duration-200 hover:-translate-y-1 hover:-translate-x-1 hover:shadow-[6px_6px_0_0_var(--theme-border-text-color)]"
         [attr.title]="tooltipText"
         (click)="onNodeClick()"
         [ngClass]="cardClass">
      <!-- Header -->
      <div class="px-3 py-1.5 border-b-2 border-slate-900 bg-slate-900 flex items-center justify-between gap-2 group-hover:bg-slate-800 transition-colors">
        <span class="font-mono text-[9px] font-black text-emerald-400 tracking-widest truncate">{{ data.codigo }}</span>
        <span class="text-[8px] font-black px-1.5 py-0.5 uppercase tracking-wider shrink-0 transition-transform hover:scale-105"
              [ngClass]="prioridadClass">{{ data.prioridad }}</span>
      </div>
      <!-- Body -->
      <div class="flex-1 px-3 py-2 flex flex-col gap-1.5 overflow-hidden">
        <p class="text-[11px] font-black uppercase tracking-wide text-slate-900 leading-tight line-clamp-2 group-hover:text-emerald-700 transition-colors">
          {{ data.titulo }}
        </p>
        <div class="mt-auto flex items-center justify-between">
          <span class="text-[8px] font-mono font-bold uppercase tracking-widest px-1.5 py-0.5 border"
                [ngClass]="estadoClass">{{ data.estado }}</span>
          <span class="text-[8px] font-mono text-slate-500 truncate ml-2" [attr.title]="data.usuarioAsignado || data.usuarioCreador">{{ data.usuarioAsignado || data.usuarioCreador }}</span>
        </div>
      </div>
    </div>
  `,
  styles: [`:host { display: block; width: 100%; height: 100%; }`],
})
export class WorkflowNodeComponent {
  @Input() data: NodeData = {
    id: '',
    codigo: '',
    titulo: '',
    estado: 'PENDIENTE',
    prioridad: 'MEDIA',
    usuarioCreador: '',
    usuarioAsignado: null,
    departamento: '',
    estadoSla: null,
    minutosRestantesSla: null,
    fechaActualizacion: null
  };
  @Output() nodeClicked = new EventEmitter<NodeData>();

  get tooltipText(): string {
    const responsable = this.data.usuarioAsignado || this.data.usuarioCreador || 'Sin asignar';
    const sla = this.data.estadoSla ? `SLA: ${this.formatearSla(this.data.estadoSla, this.data.minutosRestantesSla)}` : 'SLA: Sin dato';
    const actualizacion = this.data.fechaActualizacion ? `Actualizado: ${this.data.fechaActualizacion}` : 'Actualizado: Sin dato';

    return [
      `Codigo: ${this.data.codigo}`,
      `Estado: ${this.data.estado}`,
      `Prioridad: ${this.data.prioridad}`,
      `Departamento: ${this.data.departamento}`,
      `Responsable: ${responsable}`,
      sla,
      actualizacion,
    ].join('\n');
  }

  get cardClass(): string {
    return ESTADO_COLORS[this.data.estado] ?? 'border-slate-400 bg-white';
  }
  get estadoClass(): string {
    const map: Record<string, string> = {
      PENDIENTE:   'border-amber-500 text-amber-700 bg-amber-50',
      EN_REVISION: 'border-blue-500 text-blue-700 bg-blue-50',
      APROBADO:    'border-emerald-500 text-emerald-700 bg-emerald-50',
      RECHAZADO:   'border-red-500 text-red-700 bg-red-50',
    };
    return map[this.data.estado] ?? 'border-slate-400 text-slate-700';
  }
  get prioridadClass(): string {
    return PRIORIDAD_COLORS[this.data.prioridad] ?? 'bg-slate-200 text-slate-700';
  }

  onNodeClick() {
    this.nodeClicked.emit(this.data);
  }

  private formatearSla(estadoSla: string, minutosRestantesSla?: number | null): string {
    if (minutosRestantesSla === null || minutosRestantesSla === undefined) {
      return estadoSla;
    }

    if (minutosRestantesSla < 0) {
      return `${estadoSla} (${Math.abs(minutosRestantesSla)}m excedido)`;
    }

    return `${estadoSla} (${minutosRestantesSla}m restantes)`;
  }
}
