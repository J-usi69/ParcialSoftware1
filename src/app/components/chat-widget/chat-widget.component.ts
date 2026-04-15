import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AsistenteIAService } from '../../api/api/asistenteIA.service';
import { ApiResponseChatIAResponse } from '../../api/model/apiResponseChatIAResponse';
import { AuthService, UserContext } from '../../auth/auth.service';

interface ChatMessage {
  text: string;
  isAi: boolean;
  time: Date;
  intent?: string;
  kind?: 'normal' | 'error';
}

import { Router } from '@angular/router';

@Component({
  selector: 'app-chat-widget',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './chat-widget.component.html'
})
export class ChatWidgetComponent {
  private readonly aiService = inject(AsistenteIAService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  
  readonly user = computed(() => this.authService.currentUser());

  readonly quickCommands = computed(() => this.getQuickCommands(this.user()?.rol));

  isOpen = signal(false);
  messages = signal<ChatMessage[]>([]);
  currentMessage = signal('');
  isLoading = signal(false);
  pendingActionIntent = signal<string | null>(null);
  pendingActionSummary = signal<string | null>(null);

  toggleChat() {
    const willOpen = !this.isOpen();
    this.isOpen.set(willOpen);

    if (willOpen && this.messages().length === 0) {
      this.seedInitialMessage();
    }
  }

  expandirChat() {
    this.isOpen.set(false);
    this.router.navigate(['/asistente']);
  }

  sendMessage(overrideMessage?: string) {
    const msg = (overrideMessage ?? this.currentMessage()).trim();
    if (!msg) return;

    const user = this.authService.currentUser();
    if (!user?.username) {
      this.pushAiMessage('No se detecto sesion activa para usar el asistente.', 'CONTEXTO_INVALIDO', 'error');
      return;
    }

    this.messages.update(m => [...m, { text: msg, isAi: false, time: new Date(), kind: 'normal' }]);
    this.currentMessage.set('');
    this.isLoading.set(true);

    this.aiService.enviarMensajeUsuario({
      mensaje: msg,
      usuarioId: user.username
    }).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        this.processBackendResponse(res);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.pushAiMessage(this.extractErrorMessage(err), 'ERROR_COMUNICACION', 'error');
      }
    });
  }

  useQuickCommand(command: string) {
    this.currentMessage.set(command);
  }

  confirmarAccionPendiente() {
    if (this.isLoading()) return;
    this.sendMessage('confirmar');
  }

  cancelarAccionPendiente() {
    if (this.isLoading()) return;
    this.sendMessage('cancelar');
  }

  private processBackendResponse(res: ApiResponseChatIAResponse) {
    const intent = res.datos?.intencionDetectada;
    const text = res.datos?.respuesta?.trim();

    if (!res.exito) {
      this.pushAiMessage(res.mensaje || 'No pude procesar la solicitud.', intent || 'ERROR_BACKEND', 'error');
      this.handlePendingActionByIntent(intent, text);
      return;
    }

    if (text) {
      this.pushAiMessage(text, intent, this.resolveMessageKind(intent));
      this.handlePendingActionByIntent(intent, text);
      return;
    }

    if (res.mensaje) {
      this.pushAiMessage(res.mensaje, intent, this.resolveMessageKind(intent));
      this.handlePendingActionByIntent(intent, res.mensaje);
      return;
    }

    this.pushAiMessage('Respuesta recibida sin contenido.', intent || 'RESPUESTA_VACIA', 'error');
    this.handlePendingActionByIntent(intent, '');
  }

  private pushAiMessage(text: string, intent?: string, kind: 'normal' | 'error' = 'normal') {
    this.messages.update(m => [
      ...m,
      {
        text,
        isAi: true,
        time: new Date(),
        intent,
        kind
      }
    ]);
  }

  private handlePendingActionByIntent(intent?: string, text?: string) {
    if (!intent) {
      return;
    }

    if (intent.startsWith('ACCION_PENDIENTE_')) {
      this.pendingActionIntent.set(intent);
      this.pendingActionSummary.set(this.extractPendingActionSummary(text || 'Accion pendiente por confirmar'));
      return;
    }

    if (
      intent.startsWith('ACCION_')
      || intent === 'SIN_ACCION_PENDIENTE'
      || intent === 'CONTEXTO_CAMBIADO'
    ) {
      this.pendingActionIntent.set(null);
      this.pendingActionSummary.set(null);
    }
  }

  private extractPendingActionSummary(text: string): string {
    const lines = text
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      return 'Accion pendiente por confirmar';
    }

    if (
      lines.length > 1
      && (lines[0].toLowerCase().includes('accion preparada') || lines[0].toLowerCase().includes('se reemplazo'))
    ) {
      return lines[1];
    }

    return lines[0];
  }

  private resolveMessageKind(intent?: string): 'normal' | 'error' {
    if (!intent) {
      return 'normal';
    }

    if (
      intent.includes('ERROR')
      || intent.includes('INVALIDO')
      || intent.includes('NO_PERMITIDA')
      || intent.includes('NO_ENCONTRADA')
      || intent.includes('SIN_PERMISO')
      || intent.includes('SIN_ACCION_PENDIENTE')
      || intent.includes('CONTEXTO_')
    ) {
      return 'error';
    }

    return 'normal';
  }

  private seedInitialMessage() {
    const current = this.authService.currentUser();
    if (!current) {
      this.pushAiMessage('Inicia sesion para obtener respuestas por rol y ejecutar acciones.', 'BIENVENIDA');
      return;
    }

    const base = 'Asistente listo para ' + current.rol.toLowerCase() + ' de ' + current.departamento + '.';
    const hint = this.quickCommands().length
      ? ' Usa los atajos de abajo o escribe una instruccion.'
      : ' Escribe una instruccion para comenzar.';

    this.pushAiMessage(base + hint, 'BIENVENIDA');
  }

  private getQuickCommands(role?: UserContext['rol']): string[] {
    switch (role) {
      case 'SOLICITANTE':
        return [
          'Resumen de mis solicitudes',
          '¿Hay algún documento atorado?',
          'Busca por WF-2026-001'
        ];
      case 'REVISOR':
        return [
          'Siguiente tarea urgente',
          'Analiza el departamento',
          'Aprueba WF-2026-001 y ciérralo',
          'Reasigna WF-2026-001 a Sistemas'
        ];
      case 'ADMINISTRADOR':
        return [
          'Analiza toda la cola',
          '¿Dónde están los cuellos de botella?',
          'Asigna WF-2026-001 a maria',
          'Activa protocolo masivo en RRHH'
        ];
      default:
        return ['Estadísticas generales'];
    }
  }

  private extractErrorMessage(err: unknown): string {
    const fallback = 'No pude comunicarme con el asistente en este momento.';

    if (!err || typeof err !== 'object') {
      return fallback;
    }

    const candidate = err as {
      error?: { mensaje?: string; errores?: Record<string, string[]> };
      message?: string;
    };

    if (candidate.error?.mensaje) {
      return candidate.error.mensaje;
    }

    if (candidate.error?.errores) {
      const firstKey = Object.keys(candidate.error.errores)[0];
      if (firstKey && candidate.error.errores[firstKey]?.length) {
        return candidate.error.errores[firstKey][0];
      }
    }

    if (candidate.message) {
      return candidate.message;
    }

    return fallback;
  }
}
