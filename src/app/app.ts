import { Component, effect, inject, OnDestroy, signal } from '@angular/core';
import { RouterOutlet, Router, RouterLink } from '@angular/router';
import { ChatWidgetComponent } from './components/chat-widget/chat-widget.component';
import { AuthService } from './auth/auth.service';
import { WorkflowSupportService } from './workflow/workflow-support.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, ChatWidgetComponent],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnDestroy {
  authService = inject(AuthService);
  router = inject(Router);
  private workflowSupportService = inject(WorkflowSupportService);
  private presenceHeartbeatTimer: ReturnType<typeof setInterval> | null = null;
  
  protected readonly title = signal('workflow-frontend-angular');

  constructor() {
    effect(() => {
      const user = this.authService.currentUser();

      if (user) {
        this.iniciarHeartbeatPresencia();
      } else {
        this.detenerHeartbeatPresencia();
      }
    });
  }

  logout() {
    this.detenerHeartbeatPresencia();

    this.workflowSupportService.cerrarSesionPresencia().subscribe({
      next: () => this.finalizarLogout(),
      error: () => this.finalizarLogout()
    });
  }

  ngOnDestroy() {
    this.detenerHeartbeatPresencia();
  }

  private iniciarHeartbeatPresencia() {
    if (this.presenceHeartbeatTimer) {
      return;
    }

    this.enviarHeartbeatPresencia();
    this.presenceHeartbeatTimer = setInterval(() => {
      this.enviarHeartbeatPresencia();
    }, 30000);
  }

  private detenerHeartbeatPresencia() {
    if (!this.presenceHeartbeatTimer) {
      return;
    }

    clearInterval(this.presenceHeartbeatTimer);
    this.presenceHeartbeatTimer = null;
  }

  private enviarHeartbeatPresencia() {
    this.workflowSupportService.registrarHeartbeatPresencia().subscribe({
      error: () => {
        // Silencioso para no interrumpir UX si hay latencia temporal.
      }
    });
  }

  private finalizarLogout() {
    this.authService.logout();
    this.router.navigate(['/login']);
  }
}
