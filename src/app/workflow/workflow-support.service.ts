import { HttpClient } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { BASE_PATH } from '../api/variables';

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
      .get<ApiResponse<string[]>>(`${this.basePath}/api/v1/workflows/catalogo/departamentos`)
      .pipe(map((res) => res.datos || []));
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
}
