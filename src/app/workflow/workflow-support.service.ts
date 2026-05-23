import { HttpClient } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { BASE_PATH } from '../api/variables';
import { SolicitudResponse } from '../api/model/solicitudResponse';

interface ApiResponse<T> {
  exito?: boolean;
  mensaje?: string;
  datos?: T;
}

export interface ReasignacionRecomendacion {
  departamentoActual: string;
  departamentoSugerido: string | null;
  colaPendiente: Record<string, number>;
  departamentosDisponibles: string[];
}

export interface PresenciaUsuario {
  username: string;
  nombreCompleto: string;
  rol: 'SOLICITANTE' | 'REVISOR' | 'ADMINISTRADOR';
  departamento: string;
  avatarUrl?: string;
  ultimoLatido: string;
}

export interface PresenciaResumen {
  totalOnlineSistema: number;
  totalOnlineVisible: number;
  totalEnDepartamento: number;
  departamentoContexto: string;
  usuariosOnline: PresenciaUsuario[];
  usuariosDepartamento: PresenciaUsuario[];
  generadoEn: string;
}

import { signal } from '@angular/core';

export interface DiagramaBpmnResponse {
  xml: string;
  editadoPor: string;
  departamentoEditor: string;
  comentario: string;
  version: number;
  fechaCreacion: string;
  fechaActualizacion: string;
}

export interface BpmnSseEvent {
  type: string;
  data: any;
}

@Injectable({
  providedIn: 'root'
})
export class WorkflowSupportService {
  constructor(
    private http: HttpClient,
    @Inject(BASE_PATH) private basePath: string
  ) {}

  readonly presenciaResumen = signal<PresenciaResumen | null>(null);

  actualizarResumenLocal() {
    this.obtenerResumenPresencia().subscribe({
      next: (data) => this.presenciaResumen.set(data),
      error: () => console.error('[SYS] Presence sync failed')
    });
  }

  obtenerCatalogoDepartamentos(): Observable<string[]> {
    return this.http
      .get<{ exito?: boolean; datos?: string[] }>(`${this.basePath}/api/v1/departamentos/nombres`)
      .pipe(map((res) => res.datos || []));
  }

  obtenerDiagramaCalles(): Observable<Record<string, SolicitudResponse[]>> {
    return this.http
      .get<ApiResponse<Record<string, SolicitudResponse[]>>>(`${this.basePath}/api/v1/workflows/diagrama/calles`)
      .pipe(
        map((res) => {
          if (!res.datos) {
            throw new Error(res.mensaje || 'No se pudo obtener el diagrama por calles');
          }
          return res.datos;
        })
      );
  }

  obtenerRecomendacionReasignacion(id: string): Observable<ReasignacionRecomendacion> {
    return this.http
      .get<ApiResponse<ReasignacionRecomendacion>>(
        `${this.basePath}/api/v1/workflows/${id}/recomendacion-reasignacion`
      )
      .pipe(
        map((res) => {
          if (!res.datos) {
            throw new Error(res.mensaje || 'No se pudo obtener la recomendacion');
          }
          return res.datos;
        })
      );
  }

  registrarHeartbeatPresencia(): Observable<void> {
    return this.http
      .post<ApiResponse<unknown>>(`${this.basePath}/api/v1/presencia/heartbeat`, {})
      .pipe(map(() => void 0));
  }

  cerrarSesionPresencia(): Observable<void> {
    return this.http
      .delete<ApiResponse<unknown>>(`${this.basePath}/api/v1/presencia/heartbeat`)
      .pipe(map(() => void 0));
  }

  obtenerResumenPresencia(): Observable<PresenciaResumen> {
    return this.http
      .get<ApiResponse<PresenciaResumen>>(`${this.basePath}/api/v1/presencia/resumen`)
      .pipe(
        map((res) => {
          if (!res.datos) {
            throw new Error(res.mensaje || 'No se pudo obtener el resumen de presencia');
          }
          return res.datos;
        })
      );
  }

  // ─── BPMN Diagram Persistence ──────────────────────────────────────────

  cargarDiagramaBpmn(): Observable<DiagramaBpmnResponse | null> {
    return this.http
      .get<ApiResponse<DiagramaBpmnResponse>>(`${this.basePath}/api/v1/bpmn/diagrama`)
      .pipe(map((res) => res.datos ?? null));
  }

  guardarDiagramaBpmn(xml: string, comentario?: string): Observable<DiagramaBpmnResponse> {
    return this.http
      .put<ApiResponse<DiagramaBpmnResponse>>(`${this.basePath}/api/v1/bpmn/diagrama`, { xml, comentario })
      .pipe(
        map((res) => {
          if (!res.datos) {
            throw new Error(res.mensaje || 'No se pudo guardar el diagrama');
          }
          return res.datos;
        })
      );
  }

  obtenerVersionBpmn(): Observable<number> {
    return this.http
      .get<ApiResponse<number>>(`${this.basePath}/api/v1/bpmn/version`)
      .pipe(map((res) => res.datos ?? 0));
  }

  listarWorkflowDefinitions(): Observable<any[]> {
    return this.http
      .get<ApiResponse<any[]>>(`${this.basePath}/api/v1/bpmn/definitions`)
      .pipe(map((res) => res.datos || []));
  }

  obtenerWorkflowDefinition(key: string): Observable<any> {
    return this.http
      .get<ApiResponse<any>>(`${this.basePath}/api/v1/bpmn/definitions/${key}`)
      .pipe(map((res) => res.datos ?? null));
  }

  guardarWorkflowDefinition(defPayload: any, usuario: string, departamento: string): Observable<any> {
    return this.http
      .post<ApiResponse<any>>(`${this.basePath}/api/v1/bpmn/definitions`, defPayload, {
        headers: {
          'X-Usuario': usuario || 'anonimo',
          'X-Departamento': departamento || ''
        }
      })
      .pipe(
        map((res) => {
          if (!res.datos) {
            throw new Error(res.mensaje || 'No se pudo guardar la definicion de workflow');
          }
          return res.datos;
        })
      );
  }

  asociarProcesoBpm(solicitudId: string, workflowDefinitionId: string, tareaId: string, tareaNombre: string): Observable<any> {
    return this.http
      .patch<ApiResponse<any>>(`${this.basePath}/api/v1/workflows/${solicitudId}/bpm-proceso`, null, {
        params: { workflowDefinitionId, tareaId, tareaNombre }
      })
      .pipe(map((res) => {
        if (!res.datos) {
          throw new Error(res.mensaje || 'No se pudo asociar el proceso BPMN');
        }
        return res.datos;
      }));
  }

  cambiarTareaBpm(solicitudId: string, tareaId: string, tareaNombre: string): Observable<any> {
    return this.http
      .patch<ApiResponse<any>>(`${this.basePath}/api/v1/workflows/${solicitudId}/bpm-tarea`, null, {
        params: { tareaId, tareaNombre }
      })
      .pipe(map((res) => {
        if (!res.datos) {
          throw new Error(res.mensaje || 'No se pudo cambiar la tarea BPMN');
        }
        return res.datos;
      }));
  }

  emitirEventoColaborativo(tipo: string, payload: any): Observable<void> {
    return this.http
      .post<ApiResponse<string>>(`${this.basePath}/api/v1/bpmn/colaboracion`, { tipo, payload })
      .pipe(map(() => void 0));
  }

  /**
   * Suscribirse al stream SSE de eventos BPMN colaborativos.
   * Retorna un Observable que emite eventos del server.
   * El EventSource se reconecta automaticamente si se pierde la conexion.
   */
  suscribirEventosBpmn(): { events$: Observable<BpmnSseEvent>; close: () => void } {
    const url = `${this.basePath}/api/v1/bpmn/eventos`;
    const eventSource = new EventSource(url, { withCredentials: true });

    const events$ = new Observable<BpmnSseEvent>((subscriber) => {
      eventSource.addEventListener('CONNECTED', (e: any) => {
        subscriber.next({ type: 'CONNECTED', data: JSON.parse(e.data) });
      });

      eventSource.addEventListener('DIAGRAM_UPDATED', (e: any) => {
        subscriber.next({ type: 'DIAGRAM_UPDATED', data: JSON.parse(e.data) });
      });

      eventSource.addEventListener('COLABORACION', (e: any) => {
        subscriber.next({ type: 'COLABORACION', data: JSON.parse(e.data) });
      });

      eventSource.onerror = () => {
        // EventSource reconnects automatically — just log
        console.warn('[SSE] Reconectando al stream BPMN...');
      };

      return () => {
        eventSource.close();
      };
    });

    return {
      events$,
      close: () => eventSource.close()
    };
  }
}
