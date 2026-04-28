import { computed, Injectable, signal } from '@angular/core';
import { IPoint } from '@foblex/2d';
import {
  BoardConnection,
  BoardLane,
  BoardNode,
  LANE_COLORS,
  NodeType,
} from '../models/board.models';

let _uid = 0;
const uid = (prefix: string) => `${prefix}-${++_uid}-${Date.now().toString(36)}`;

/**
 * Centralised, signal-based state for the workflow board.
 *
 * Keeps lanes, nodes, and connections in writeable signals so
 * every consumer (canvas, palette, inspector) stays reactive.
 */
@Injectable()
export class BoardStateService {

  // ── Raw state ────────────────────────────────────────────────────────

  readonly lanes  = signal<BoardLane[]>([]);
  readonly nodes  = signal<BoardNode[]>([]);
  readonly connections = signal<BoardConnection[]>([]);

  readonly selectedNodeId = signal<string | null>(null);

  // ── Derived ──────────────────────────────────────────────────────────

  readonly selectedNode = computed(() => {
    const id = this.selectedNodeId();
    return id ? this.nodes().find(n => n.id === id) ?? null : null;
  });

  readonly nodeCount = computed(() => this.nodes().length);
  readonly connectionCount = computed(() => this.connections().length);

  // ── Lane operations ──────────────────────────────────────────────────

  addLane(departmentId: string, departmentName: string): BoardLane {
    const index = this.lanes().length;
    const lane: BoardLane = {
      id: uid('lane'),
      departmentId,
      departmentName,
      color: LANE_COLORS[index % LANE_COLORS.length],
      position: { x: 0, y: index * 260 },
      size: { width: 1600, height: 240 },
    };
    this.lanes.update(prev => [...prev, lane]);
    return lane;
  }

  updateLanePosition(laneId: string, position: IPoint): void {
    this.lanes.update(prev =>
      prev.map(l => l.id === laneId ? { ...l, position } : l)
    );
  }

  removeLane(laneId: string): void {
    // Also remove child nodes + their connections
    const childIds = new Set(
      this.nodes().filter(n => n.parentLaneId === laneId).map(n => n.id)
    );
    this.nodes.update(prev => prev.filter(n => n.parentLaneId !== laneId));
    this.connections.update(prev =>
      prev.filter(c =>
        !childIds.has(c.sourceOutputId.replace('-out', '')) &&
        !childIds.has(c.targetInputId.replace('-in', ''))
      )
    );
    this.lanes.update(prev => prev.filter(l => l.id !== laneId));
  }

  // ── Node operations ──────────────────────────────────────────────────

  addNode(type: NodeType, label: string, parentLaneId: string | null, position: IPoint): BoardNode {
    const node: BoardNode = {
      id: uid('node'),
      type,
      label,
      parentLaneId,
      position,
    };
    this.nodes.update(prev => [...prev, node]);
    return node;
  }

  updateNodePosition(nodeId: string, position: IPoint): void {
    this.nodes.update(prev =>
      prev.map(n => n.id === nodeId ? { ...n, position } : n)
    );
  }

  updateNodeLabel(nodeId: string, label: string): void {
    this.nodes.update(prev =>
      prev.map(n => n.id === nodeId ? { ...n, label } : n)
    );
  }

  updateNodeDescription(nodeId: string, description: string): void {
    this.nodes.update(prev =>
      prev.map(n => n.id === nodeId ? { ...n, description } : n)
    );
  }

  removeNode(nodeId: string): void {
    this.connections.update(prev =>
      prev.filter(c =>
        c.sourceOutputId !== `${nodeId}-out` &&
        c.targetInputId  !== `${nodeId}-in`
      )
    );
    this.nodes.update(prev => prev.filter(n => n.id !== nodeId));
    if (this.selectedNodeId() === nodeId) this.selectedNodeId.set(null);
  }

  // ── Connection operations ────────────────────────────────────────────

  addConnection(sourceOutputId: string, targetInputId: string): BoardConnection {
    const conn: BoardConnection = {
      id: uid('conn'),
      sourceOutputId,
      targetInputId,
    };
    this.connections.update(prev => [...prev, conn]);
    return conn;
  }

  removeConnection(connId: string): void {
    this.connections.update(prev => prev.filter(c => c.id !== connId));
  }

  // ── Selection ────────────────────────────────────────────────────────

  selectNode(nodeId: string | null): void {
    this.selectedNodeId.set(nodeId);
  }

  // ── Bulk / reset ─────────────────────────────────────────────────────

  clear(): void {
    this.lanes.set([]);
    this.nodes.set([]);
    this.connections.set([]);
    this.selectedNodeId.set(null);
  }
}
