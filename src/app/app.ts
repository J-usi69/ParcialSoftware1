import { Component, effect, inject, signal, computed } from '@angular/core';
import { RouterOutlet, Router, RouterLink, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs';
import { ChatWidgetComponent } from './components/chat-widget/chat-widget.component';
import { OnlineUsersWidgetComponent, OnlineUser } from './components/online-users-widget/online-users-widget.component';
import { PwaInstallBannerComponent } from './components/pwa-install-banner/pwa-install-banner.component';
import { AuthService } from './auth/auth.service';
import { WorkflowSupportService } from './workflow/workflow-support.service';
import { BASE_PATH } from './api/variables';
import { FcmService } from './notifications/fcm.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, ChatWidgetComponent, OnlineUsersWidgetComponent, PwaInstallBannerComponent],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  private static readonly FULL_BLEED_ROUTES = ['/mapa-avanzado', '/bpmn', '/workflow'];

  authService = inject(AuthService);
  router = inject(Router);
  basePath = inject(BASE_PATH);
  private workflowSupportService = inject(WorkflowSupportService);
  private readonly fcmService = inject(FcmService);

  protected readonly title = signal('workflow-frontend-angular');
  mobileMenuOpen = signal(false);
  private readonly _isFullBleed = signal(false);
  isFullBleedRoute = this._isFullBleed.asReadonly();
  private lastUserId: string | null = null;
  notificationStatus = computed(() => this.fcmService.status());

  // Cache buster estático cargado en el inicio de la app para forzar recarga de avatares modificados sin causar loops de detección
  public readonly cacheBuster = new Date().getTime();

  onlineUsersForWidget = computed<OnlineUser[]>(() => {
    const visibles = this.workflowSupportService.presenciaResumen()?.usuariosOnline ?? [];
    return visibles.map(u => ({
      username: u.username,
      nombreCompleto: u.nombreCompleto,
      rol: u.rol,
      departamento: u.departamento,
      avatarUrl: (u as any).avatarUrl,
      ultimoLatido: u.ultimoLatido
    }));
  });

  totalOnlineSistema = computed(() => {
    return this.workflowSupportService.presenciaResumen()?.totalOnlineSistema ?? 0;
  });

  constructor() {
    // Detect full-bleed routes for layout
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd)
    ).subscribe(e => {
      this._isFullBleed.set(
        App.FULL_BLEED_ROUTES.some(r => e.urlAfterRedirects.startsWith(r))
      );
    });

    effect((onCleanup) => {
      const user = this.authService.currentUser();

      if (user) {
        this.lastUserId = user.username;
        this.enviarHeartbeatPresencia();
        this.workflowSupportService.actualizarResumenLocal();
        void this.fcmService.refreshStatus(user.username);
        
        const timerId = setInterval(() => {
          this.enviarHeartbeatPresencia();
          this.workflowSupportService.actualizarResumenLocal();
        }, 5000);
        
        onCleanup(() => clearInterval(timerId));
      } else if (this.lastUserId) {
        void this.fcmService.unregisterForUser(this.lastUserId);
        this.lastUserId = null;
      }
    });
  }

  activarNotificaciones() {
    const user = this.authService.currentUser();
    if (!user) return;

    void this.fcmService.registerForUser(user.username);
  }

  logout() {
    this.workflowSupportService.cerrarSesionPresencia().subscribe({
      next: () => this.finalizarLogout(),
      error: () => this.finalizarLogout()
    });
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
