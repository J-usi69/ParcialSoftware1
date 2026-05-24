import { Component, computed, inject, signal, effect, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { WorkflowSupportService, PresenciaResumen } from '../../workflow/workflow-support.service';
import { AiCopilotComponent } from '../ai-copilot/ai-copilot.component';
import { SolicitudResponse } from '../../api/model/solicitudResponse';
import { CopilotEvent } from '../ai-copilot/ai-copilot.types';
import { rxResource } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';

@Component({
  selector: 'app-chat-widget',
  standalone: true,
  imports: [AiCopilotComponent],
  templateUrl: './chat-widget.component.html'
})
export class ChatWidgetComponent implements OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly workflowSupportService = inject(WorkflowSupportService);
  
  readonly user = computed(() => this.authService.currentUser());

  isOpen = signal(false);
  
  // Data for the Copilot
  private pollTick = signal(0);

  callesResource = rxResource({
    params: () => {
      const open = this.isOpen();
      const tick = this.pollTick();
      const user = this.authService.currentUser();
      return { open, tick, user };
    },
    stream: (loader: any) => {
      const request = loader.request;
      if (!request || !request.open || !request.user) return of({} as Record<string, SolicitudResponse[]>);
      return this.workflowSupportService.obtenerDiagramaCalles();
    }
  });

  presenciaResource = rxResource({
    params: () => {
      const open = this.isOpen();
      const tick = this.pollTick();
      const user = this.authService.currentUser();
      return { open, tick, user };
    },
    stream: (loader: any) => {
      const request = loader.request;
      if (!request || !request.open || !request.user) return of(null as any);
      return this.workflowSupportService.obtenerResumenPresencia();
    }
  });

  callesData = computed(() => this.callesResource.value() || ({} as Record<string, SolicitudResponse[]>));
  presencia = computed(() => this.presenciaResource.value() || null);

  constructor() {
    effect((onCleanup) => {
      if (this.isOpen()) {
        const timerId = setInterval(() => {
          this.pollTick.update(t => t + 1);
        }, 15000);
        onCleanup(() => clearInterval(timerId));
      }
    });
  }

  ngOnDestroy() {
  }

  toggleChat() {
    this.isOpen.update(v => !v);
  }

  expandirChat() {
    this.isOpen.set(false);
    this.router.navigate(['/asistente']);
  }

  onCopilotEvent(event: CopilotEvent) {
    if (event.type === 'navigate' && event.payload) {
      this.router.navigate(event.payload);
      this.isOpen.set(false);
    } else if (event.type === 'refresh') {
      this.callesResource.reload();
      this.presenciaResource.reload();
    } else if (event.type === 'focus_lane' || event.type === 'focus_node') {
      // If we are globally floating and they click focus, take them to the map
      this.router.navigate(['/mapa-avanzado']);
      this.isOpen.set(false);
    }
  }
}
