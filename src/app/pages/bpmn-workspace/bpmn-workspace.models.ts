export type EstadoWorkflow = 'PENDIENTE' | 'EN_REVISION' | 'APROBADO' | 'RECHAZADO' | 'BLOQUEADO' | 'SLA_CRITICO';

export interface BpmnSelectionInfo {
  id: string;
  name: string;
  type: string;
  estado?: EstadoWorkflow;
}

export interface CollaboratorCursor {
  username: string;
  x: number;
  y: number;
  name?: string;
  rol?: string;
  depto?: string;
  lastSeen: number;
}

export interface KpiCard {
  label: string;
  estado: EstadoWorkflow;
  count: number;
  bg: string;
}

export interface NodeMetrics {
  total: number;
  slaCritico: number;
  slaPorVencer: number;
  urgentes: number;
  promedioMinutos: number;
  promedioLabel: string;
}

export type DrillDownTab = 'solicitudes' | 'backlog' | 'documentos' | 'usuarios' | 'tiempos';
