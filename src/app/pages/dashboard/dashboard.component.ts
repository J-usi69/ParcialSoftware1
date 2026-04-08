import { Component, inject, Injector, OnInit, signal } from '@angular/core';
import { NgDiagramComponent, initializeModel, provideNgDiagram } from 'ng-diagram';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { WorkflowDepartamentalService } from '../../api/api/workflowDepartamental.service';
import { SolicitudResponse } from '../../api/model/solicitudResponse';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [NgDiagramComponent, DatePipe, RouterLink, ReactiveFormsModule],
  providers: [provideNgDiagram()],
  templateUrl: './dashboard.component.html'
})
export class DashboardComponent implements OnInit {
  private workflowService = inject(WorkflowDepartamentalService);
  private fb = inject(FormBuilder);
  private injector = inject(Injector);
  authService = inject(AuthService);
  
  solicitudes = signal<SolicitudResponse[]>([]);
  metadata = signal<Record<string, any>>({});
  private prioridadPeso: Record<string, number> = {
    URGENTE: 0,
    ALTA: 1,
    MEDIA: 2,
    BAJA: 3
  };
  
  diagramModel = signal<any>(initializeModel());

  searchControl = this.fb.control('');

  ngOnInit() {
    this.cargarEstadisticas();
    this.cargarSolicitudes();
  }

  cargarEstadisticas() {
    const user = this.authService.currentUser();
    if (!user) return;

    this.workflowService.obtenerEstadisticas().subscribe({
      next: (res) => {
        if (res.datos) {
          this.metadata.set(res.datos);
          this.construirDiagrama(res.datos);
        }
      },
      error: (err) => console.error('Error fetching stats', err)
    });
  }

  cargarSolicitudes() {
    const user = this.authService.currentUser();
    if (!user) return;

    let obs;
    if (user.rol === 'SOLICITANTE') {
      obs = this.workflowService.listarPorUsuario(user.username);
    } else if (user.rol === 'REVISOR') {
      obs = this.workflowService.listarPorDepartamento(user.departamento);
    } else {
      obs = this.workflowService.listarTodas();
    }

    obs.subscribe({
      next: (res) => {
        if (res.datos) {
          this.solicitudes.set(this.ordenarSolicitudes(res.datos));
        }
      },
      error: (err) => console.error('Error fetching solicitudes', err)
    });
  }

  buscarSolicitudes() {
    const query = this.searchControl.value;
    if (!query || query.trim() === '') {
      this.cargarSolicitudes();
      return;
    }

    // Try search by Title
    this.workflowService.buscarPorTitulo(query.trim()).subscribe({
      next: (res) => {
        if (res.datos && res.datos.length > 0) {
          this.solicitudes.set(this.ordenarSolicitudes(res.datos));
        } else {
          // Fallback to Codigo if title misses
          this.workflowService.obtenerPorCodigo(query.trim().toUpperCase()).subscribe({
            next: (resCod) => {
              if (resCod.datos) {
                this.solicitudes.set([resCod.datos as SolicitudResponse]);
              } else {
                this.solicitudes.set([]);
              }
            },
            error: () => this.solicitudes.set([])
          });
        }
      },
      error: (err) => console.error('Error searching', err)
    });
  }

  private ordenarSolicitudes(solicitudes: SolicitudResponse[]): SolicitudResponse[] {
    return [...solicitudes].sort((a, b) => {
      const pesoA = this.prioridadPeso[a.prioridad || 'MEDIA'] ?? 99;
      const pesoB = this.prioridadPeso[b.prioridad || 'MEDIA'] ?? 99;
      if (pesoA !== pesoB) {
        return pesoA - pesoB;
      }

      const fechaA = a.fechaCreacion ? new Date(a.fechaCreacion).getTime() : 0;
      const fechaB = b.fechaCreacion ? new Date(b.fechaCreacion).getTime() : 0;
      return fechaB - fechaA;
    });
  }

  construirDiagrama(stats: any) {
    // Si la API devuelve el wrapper 'porEstado', úsalo. Si no, usa stats directo.
    const counts = stats?.porEstado || stats || {};
    
    const pendCount = counts['PENDIENTE'] || 0;
    const revCount = counts['EN_REVISION'] || 0;
    const appCount = counts['APROBADO'] || 0;
    const rejCount = counts['RECHAZADO'] || 0;

    this.diagramModel.set(initializeModel({
      nodes: [
        { id: '1', position: { x: 50, y: 150 }, data: { label: `PENDIENTE (${pendCount})` } },
        { id: '2', position: { x: 300, y: 150 }, data: { label: `EN REVISIÓN (${revCount})` } },
        { id: '3', position: { x: 550, y: 50 }, data: { label: `APROBADO (${appCount})` } },
        { id: '4', position: { x: 550, y: 250 }, data: { label: `RECHAZADO (${rejCount})` } },
      ],
      edges: [
        {
          id: 'e1-2',
          source: '1',
          sourcePort: 'port-right',
          targetPort: 'port-left',
          target: '2',
          data: {},
        },
        {
          id: 'e2-3',
          source: '2',
          sourcePort: 'port-right',
          targetPort: 'port-left',
          target: '3',
          data: {},
        },
        {
          id: 'e2-4',
          source: '2',
          sourcePort: 'port-right',
          targetPort: 'port-left',
          target: '4',
          data: {},
        },
      ],
    }, this.injector));
  }
}
