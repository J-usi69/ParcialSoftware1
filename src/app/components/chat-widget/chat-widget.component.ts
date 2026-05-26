import { Component, computed, inject, signal, OnDestroy, ViewChild, ElementRef, AfterViewChecked, effect } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../auth/auth.service';
import { AsistenteIAService } from '../../api/api/asistenteIA.service';
import { VoiceRecognitionService } from '../../shared/services/voice-recognition.service';

export interface SimpleChatMessage {
  id: string;
  text: string;
  isAi: boolean;
  time: Date;
  kind?: 'normal' | 'error' | 'success';
}

@Component({
  selector: 'app-chat-widget',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule],
  providers: [VoiceRecognitionService],
  templateUrl: './chat-widget.component.html'
})
export class ChatWidgetComponent implements OnDestroy, AfterViewChecked {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly iaService = inject(AsistenteIAService);
  readonly voiceService = inject(VoiceRecognitionService);
  
  readonly user = computed(() => this.authService.currentUser());

  isOpen = signal(false);
  isThinking = signal(false);
  currentInput = signal('');

  @ViewChild('chatScroll') private chatScrollEl?: ElementRef;
  private shouldScroll = false;

  readonly chatMessages = signal<SimpleChatMessage[]>([
    {
      id: 'init_welcome',
      text: '¡Hola! Soy tu Asistente Técnico IA. Puedes hacerme consultas técnicas sobre los procesos, auditar métricas de SLA o dictarme acciones por voz haciendo clic en el micrófono de la barra inferior. ¿En qué te ayudo hoy?',
      isAi: true,
      time: new Date(),
      kind: 'normal'
    }
  ]);

  constructor() {
    effect(() => {
      const text = this.voiceService.transcript();
      if (text) {
        this.currentInput.set(text);
      }
    });
  }

  ngOnDestroy() {
    if (this.voiceService.isListening()) {
      this.voiceService.stop();
    }
  }

  ngAfterViewChecked() {
    if (this.shouldScroll && this.chatScrollEl) {
      this.scrollToBottom();
      this.shouldScroll = false;
    }
  }

  private scrollToBottom() {
    try {
      const el = this.chatScrollEl?.nativeElement;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    } catch (err) {}
  }

  toggleChat() {
    this.isOpen.update(v => !v);
    this.shouldScroll = true;
  }

  expandirChat() {
    this.isOpen.set(false);
    this.router.navigate(['/asistente']);
  }

  toggleListening() {
    if (this.voiceService.isListening()) {
      this.voiceService.stop();
    } else {
      this.voiceService.start();
    }
  }

  enviarMensaje() {
    const msg = this.currentInput().trim();
    if (!msg || this.isThinking()) return;

    const user = this.authService.currentUser();
    if (!user?.username) return;

    // Deactivate and clear voice dictation if running
    if (this.voiceService.isListening()) {
      this.voiceService.stop();
    }
    this.voiceService.clear();

    // Add User Message
    this.chatMessages.update(m => [...m, {
      id: `user_${Date.now()}`,
      text: msg,
      isAi: false,
      time: new Date(),
      kind: 'normal'
    }]);

    this.currentInput.set('');
    this.isThinking.set(true);
    this.shouldScroll = true;

    // Call Backend IA Service
    this.iaService.enviarMensajeUsuario({
      mensaje: msg,
      usuarioId: user.username
    }).subscribe({
      next: (res: any) => {
        this.isThinking.set(false);
        const reply = res.datos?.respuesta || res.mensaje || 'Procesado sin respuesta.';
        const intent = res.datos?.intencionDetectada;
        
        let kind: 'normal' | 'error' | 'success' = 'normal';
        if (intent) {
          if (intent.includes('ERROR') || intent.includes('INVALIDO')) kind = 'error';
          else if (intent.includes('EXITO') || intent.includes('EJECUTADA')) kind = 'success';
        }

        this.chatMessages.update(m => [...m, {
          id: `ai_${Date.now()}`,
          text: reply,
          isAi: true,
          time: new Date(),
          kind
        }]);
        this.shouldScroll = true;
      },
      error: (err: any) => {
        this.isThinking.set(false);
        const errorText = err?.error?.mensaje || err?.message || 'Error conectando con AI Core.';
        this.chatMessages.update(m => [...m, {
          id: `err_${Date.now()}`,
          text: errorText,
          isAi: true,
          time: new Date(),
          kind: 'error'
        }]);
        this.shouldScroll = true;
      }
    });
  }
}
