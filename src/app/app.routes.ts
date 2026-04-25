import { Routes } from '@angular/router';
import { authGuard } from './auth/auth.guard';
import { roleGuard } from './auth/role.guard';

export const routes: Routes = [
  {
    path: '',
    canActivate: [authGuard],
    children: [
      {
        path: '',
        loadComponent: () => import('./pages/dashboard/dashboard.component').then(m => m.DashboardComponent)
      },
      {
        path: 'crear',
        canActivate: [roleGuard],
        data: { roles: ['SOLICITANTE', 'ADMINISTRADOR'] },
        loadComponent: () => import('./pages/crear-solicitud/crear-solicitud.component').then(m => m.CrearSolicitudComponent)
      },
      {
        path: 'usuarios',
        canActivate: [roleGuard],
        data: { roles: ['ADMINISTRADOR'] },
        loadComponent: () => import('./pages/admin-usuarios/admin-usuarios.component').then(m => m.AdminUsuariosComponent)
      },
      {
        path: 'departamentos',
        canActivate: [roleGuard],
        data: { roles: ['ADMINISTRADOR'] },
        loadComponent: () => import('./pages/admin-departamentos/admin-departamentos.component').then(m => m.AdminDepartamentosComponent)
      },
      {
        path: 'detalle/:id',
        loadComponent: () => import('./pages/detalle-solicitud/detalle-solicitud.component').then(m => m.DetalleSolicitudComponent)
      },
      {
        path: 'asistente',
        loadComponent: () => import('./pages/ai-assistant/ai-assistant.component').then(m => m.AiAssistantComponent)
      },
      {
        path: 'mapa-avanzado',
        loadComponent: () => import('./pages/workflow-map/workflow-map.component').then(m => m.WorkflowMapComponent)
      },
      {
        path: 'bpmn',
        loadComponent: () => import('./pages/workflow-bpmn/workflow-bpmn.component').then(m => m.WorkflowBpmnComponent)
      },
            {
        path: 'workflow',
        loadComponent: () => import('./pages/workflow-board/workflow-board.component').then(m => m.WorkflowBoardComponent)
      }
    ]
  },
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login.component').then(m => m.LoginComponent)
  }
];
