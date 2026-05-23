import { Component, computed, inject, signal, ViewChild, ElementRef, AfterViewChecked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe, NgClass, UpperCasePipe } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { AsistenteIAService } from '../../api/api/asistenteIA.service';
import { ApiResponseChatIAResponse } from '../../api/model/apiResponseChatIAResponse';
import { AuthService, UserContext } from '../../auth/auth.service';

interface ChatMessage {
  text: string;
  isAi: boolean;
  time: Date;
  intent?: string;
  kind?: 'normal' | 'error' | 'success' | 'warning';
  actionData?: any;
  safeHtml?: SafeHtml;
}

@Component({
  selector: 'app-ai-assistant-page',
  standalone: true,
  imports: [FormsModule, DatePipe, NgClass],
  templateUrl: './ai-assistant.component.html',
  styleUrl: './ai-assistant.component.css'
})
export class AiAssistantComponent implements AfterViewChecked {
  private readonly aiService = inject(AsistenteIAService);
  private readonly authService = inject(AuthService);
  private readonly sanitizer = inject(DomSanitizer);
  
  @ViewChild('scrollContainer') private scrollContainer!: ElementRef;

  readonly user = computed(() => this.authService.currentUser());
  readonly isAdminOrRevisor = computed(() => {
    const r = this.authService.currentUser()?.rol;
    return r === 'ADMINISTRADOR' || r === 'REVISOR';
  });

  readonly quickCommands = computed(() => this.getQuickCommands(this.user()?.rol));
  readonly bottleneckCommands = [
    'identificar cuellos de botella',
    'sugerir optimizaciones de flujo',
    'analizar prioridades urgentes'
  ];

  messages = signal<ChatMessage[]>([]);
  currentMessage = signal('');
  isLoading = signal(false);
  mobileQuickActionsOpen = signal(false);
  pendingActionIntent = signal<string | null>(null);
  pendingActionSummary = signal<string | null>(null);

  constructor() {
    this.seedInitialMessage();
  }

  ngAfterViewChecked() {
    this.scrollToBottom();
  }

  private scrollToBottom(): void {
    try {
      this.scrollContainer.nativeElement.scrollTop = this.scrollContainer.nativeElement.scrollHeight;
    } catch(err) { }
  }

  sendMessage(overrideMessage?: string) {
    const msg = (overrideMessage ?? this.currentMessage()).trim();
    if (!msg) return;

    const user = this.authService.currentUser();
    if (!user?.username) {
      this.pushAiMessage('SYS_ERROR: REQUIRES_ACTIVE_SESSION.', 'CONTEXTO_INVALIDO', 'error');
      return;
    }

    this.messages.update(m => [...m, { 
      text: msg, 
      isAi: false, 
      time: new Date(), 
      kind: 'normal',
      safeHtml: this.formatMessageText(msg, false)
    }]);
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

  useCommand(command: string) {
    this.currentMessage.set(command);
    this.mobileQuickActionsOpen.set(false);
    this.sendMessage();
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
      this.pushAiMessage(res.mensaje || 'SYS_FAILURE: OPERATION_INTERRUPTED.', intent || 'ERROR_BACKEND', 'error');
      this.handlePendingActionByIntent(intent, text);
      return;
    }

    if (text) {
      const kind = this.resolveMessageKind(intent);
      this.pushAiMessage(text, intent, kind);
      this.handlePendingActionByIntent(intent, text);
      return;
    }

    if (res.mensaje) {
      const kind = this.resolveMessageKind(intent);
      this.pushAiMessage(res.mensaje, intent, kind);
      this.handlePendingActionByIntent(intent, res.mensaje);
      return;
    }

    this.pushAiMessage('SYS_WARNING: EMPY_STREAM_RECEIVED.', intent || 'RESPUESTA_VACIA', 'warning');
    this.handlePendingActionByIntent(intent, '');
  }

  private pushAiMessage(text: string, intent?: string, kind: 'normal' | 'error' | 'success' | 'warning' = 'normal') {
    this.messages.update(m => [
      ...m,
      {
        text,
        isAi: true,
        time: new Date(),
        intent,
        kind,
        safeHtml: this.formatMessageText(text, true, kind)
      }
    ]);
  }

  private formatMessageText(text: string, isAi: boolean, kind?: string): SafeHtml {
    // 1. Escapar HTML base para evitar script injection
    let html = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    if (isAi && kind !== 'error') {
      // 2. Formatear asteriscos como negrita
      html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
      
      // 3. Formatear códigos de Workflow (ej. WF-2026-083) como BADGES
      html = html.replace(/(WF-\d{4}-\d{3,})/g, '<strong class="bg-slate-900 border-2 border-blue-500 text-white px-1.5 py-0.5 tracking-widest text-[12px] shadow-[2px_2px_0_0_#3b82f6]">$1</strong>');
      
      // 4. Formatear Separadores con Pipes (| PALABRA |) como Micro-Badges
      html = html.replace(/&lt;([A-Z_]+)&gt;/g, '<span class="px-1 text-slate-500 font-bold">$1</span>'); 
      html = html.replace(/\|\s*([A-Za-z0-9_ÁÉÍÓÚáéíóúÑñ\s]+)\s*(?=\||$)/g, '<span class="px-1.5 py-0 bg-slate-200 border-2 border-slate-900 text-[12px] font-bold shadow-[1px_1px_0_0_#94a3b8] mx-1 uppercase">$1</span>');

      // 5. Formatear listas (líneas que empiezan con "-" o "*") como TARJETAS neo-brutalistas
      html = html.replace(/^[\-\*]\s+(.*)$/gm, 
        '<div class="flex items-start gap-2 my-2 p-2 px-3 border-2 border-slate-900 bg-white shadow-[2px_2px_0_0_#94a3b8]"><div class="text-blue-600 font-black relative top-[1px]">></div><div class="flex-1 text-[13px] leading-relaxed">$1</div></div>'
      );
    }

    return this.sanitizer.bypassSecurityTrustHtml(html);
  }

  private handlePendingActionByIntent(intent?: string, text?: string) {
    if (!intent) return;

    if (intent.startsWith('ACCION_PENDIENTE_')) {
      this.pendingActionIntent.set(intent);
      this.pendingActionSummary.set(this.extractPendingActionSummary(text || 'AWAITING_USER_CONFIRMATION_'));
      return;
    }

    if (
      intent.startsWith('ACCION_')
      || intent === 'SIN_ACCION_PENDIENTE'
      || intent === 'CONTEXTO_CAMBIADO'
      || intent === 'EXITO'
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

    if (lines.length === 0) return 'AWAITING_USER_CONFIRMATION_';
    if (lines.length > 1 && (lines[0].toLowerCase().includes('preparad') || lines[0].toLowerCase().includes('reemplazo'))) {
      return lines[1];
    }
    return lines[0];
  }

  private resolveMessageKind(intent?: string): 'normal' | 'error' | 'success' | 'warning' {
    if (!intent) return 'normal';
    if (intent.includes('ERROR') || intent.includes('INVALIDO') || intent.includes('NO_PERMITIDA') || intent.includes('NO_ENCONTRADA') || intent.includes('SIN_PERMISO') || intent.includes('CONTEXTO_')) {
      return 'error';
    }
    if (intent.includes('ACCION_EJECUTADA') || intent.includes('EXITO')) {
      return 'success';
    }
    if (intent.includes('PENDIENTE')) {
      return 'warning';
    }
    return 'normal';
  }

  private seedInitialMessage() {
    const current = this.authService.currentUser();
    if (!current) {
      this.pushAiMessage('SYS_ERROR: NO_AUTHENTICATION. REQUIRES LOGIN.', 'BIENVENIDA', 'error');
      return;
    }

    const base = `WORKFLOW_AI_CORE initialized for [${current.rol}] @ ${current.departamento}.\nMemory systems online. Analytics engine connected.`;
    this.pushAiMessage(base, 'BIENVENIDA', 'success');
  }

    private getQuickCommands(role?: UserContext['rol']): string[] {
    switch (role) {
      case 'SOLICITANTE':
        return [
          'estado mis solicitudes',
          'mis solicitudes urgentes',
          'estadisticas'
        ];
      case 'REVISOR':
        return [
          'cola de trabajo',
          'estoy agotado',
          'escalar urgentes',
          'analizar vencimientos cercanos'
        ];
      case 'ADMINISTRADOR':
        return [
          'resumen del sistema completo',
          'detectar cuellos de botella',
          'escalar urgentes'
        ];
      default:
        return ['resumen'];
    }
  }

  private extractErrorMessage(err: unknown): string {
    const fallback = 'SYS_FAILURE: CONNECTION_TIMEOUT.';
    if (!err || typeof err !== 'object') return fallback;
    const candidate = err as { error?: { mensaje?: string; errores?: Record<string, string[]> }; message?: string; };
    if (candidate.error?.mensaje) return candidate.error.mensaje;
    if (candidate.error?.errores) {
      const firstKey = Object.keys(candidate.error.errores)[0];
      if (firstKey && candidate.error.errores[firstKey]?.length) return candidate.error.errores[firstKey][0];
    }
    if (candidate.message) return candidate.message;
    return fallback;
  }
}
