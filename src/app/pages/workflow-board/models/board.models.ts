/**
 * Domain models for the Foblex Flow–based workflow board.
 *
 * ─ BoardLane      → swim-lane (one per department)
 * ─ BoardNode      → a draggable workflow element inside a lane
 * ─ BoardConnection→ edge between two nodes
 * ─ PaletteItem    → template the user drags from the toolbox
 */
import { IPoint } from '@foblex/2d';

// ── Lane (swim-lane / calle) ──────────────────────────────────────────────

export interface BoardLane {
  id: string;
  departmentId: string;
  departmentName: string;
  color: string;
  position: IPoint;
  size: { width: number; height: number };
}

// ── Node ──────────────────────────────────────────────────────────────────

export type NodeType =
  | 'start'
  | 'end'
  | 'task'
  | 'decision'
  | 'subprocess'
  | 'timer'
  | 'message'
  | 'parallel'
  | 'solicitud'
  | 'estado-pendiente'
  | 'estado-revision'
  | 'estado-aprobado'
  | 'estado-rechazado';

export interface BoardNode {
  id: string;
  type: NodeType;
  label: string;
  parentLaneId: string | null;
  position: IPoint;
  description?: string;
  data?: any;
}

// ── Connection ────────────────────────────────────────────────────────────

export interface BoardConnection {
  id: string;
  sourceOutputId: string;
  targetInputId: string;
  label?: string;
}

// ── Palette (toolbox) ────────────────────────────────────────────────────

export interface PaletteItem {
  type: NodeType;
  label: string;
  icon: string;          // Material Symbols Rounded name
  description: string;
}

export const PALETTE_ITEMS: PaletteItem[] = [
  { type: 'start',      label: 'Inicio',       icon: 'play_circle',       description: 'Evento de inicio del flujo' },
  { type: 'end',        label: 'Fin',          icon: 'stop_circle',       description: 'Evento de finalización' },
  { type: 'task',       label: 'Tarea',        icon: 'task_alt',          description: 'Actividad o tarea del proceso' },
  { type: 'decision',   label: 'Decisión',     icon: 'diamond',           description: 'Compuerta de decisión (gateway)' },
  { type: 'subprocess', label: 'Subproceso',   icon: 'account_tree',      description: 'Proceso encapsulado' },
  { type: 'timer',      label: 'Temporizador', icon: 'timer',             description: 'Evento temporizado' },
  { type: 'message',    label: 'Mensaje',      icon: 'mail',              description: 'Evento de mensaje' },
  { type: 'parallel',   label: 'Paralelo',     icon: 'call_split',        description: 'Compuerta paralela' },
];

// ── Visual helpers ───────────────────────────────────────────────────────

export const NODE_COLORS: Record<NodeType, { bg: string; border: string; text: string }> = {
  start:      { bg: '#86efac', border: '#16a34a', text: '#15803d' },
  end:        { bg: '#fca5a5', border: '#dc2626', text: '#b91c1c' },
  task:       { bg: '#93c5fd', border: '#2563eb', text: '#1d4ed8' },
  decision:   { bg: '#fde047', border: '#d97706', text: '#92400e' },
  subprocess: { bg: '#c4b5fd', border: '#7c3aed', text: '#5b21b6' },
  timer:      { bg: '#fdba74', border: '#ea580c', text: '#c2410c' },
  message:    { bg: '#5eead4', border: '#0d9488', text: '#0f766e' },
  parallel:   { bg: '#f9a8d4', border: '#db2777', text: '#be185d' },
  solicitud:  { bg: '#fef08a', border: '#eab308', text: '#854d0e' },
  'estado-pendiente': { bg: '#fef08a', border: '#eab308', text: '#854d0e' }, // Yellow
  'estado-revision':  { bg: '#e9d5ff', border: '#a855f7', text: '#6b21a8' }, // Purple
  'estado-aprobado':  { bg: '#bbf7d0', border: '#22c55e', text: '#166534' }, // Green
  'estado-rechazado': { bg: '#fecaca', border: '#ef4444', text: '#991b1b' }, // Red
};

/** 8 high-quality lane colors */
export const LANE_COLORS = [
  '#0d9488', '#3b82f6', '#8b5cf6', '#ec4899',
  '#f59e0b', '#ef4444', '#6366f1', '#0ea5e9',
];
