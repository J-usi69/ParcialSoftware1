import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AsistenteIAService } from '../../api/api/asistenteIA.service';

interface ChatMessage {
  text: string;
  isAi: boolean;
  time: Date;
}

@Component({
  selector: 'app-chat-widget',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './chat-widget.component.html'
})
export class ChatWidgetComponent {
  private aiService = inject(AsistenteIAService);
  
  isOpen = signal(false);
  messages = signal<ChatMessage[]>([]);
  currentMessage = signal('');
  isLoading = signal(false);

  toggleChat() {
    this.isOpen.update(v => !v);
  }

  sendMessage() {
    const msg = this.currentMessage().trim();
    if (!msg) return;

    this.messages.update(m => [...m, { text: msg, isAi: false, time: new Date() }]);
    this.currentMessage.set('');
    this.isLoading.set(true);

    this.aiService.enviarMensajeUsuario({
      mensaje: msg,
      usuarioId: 'user123'
    }).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        if (res.datos?.respuesta) {
          this.messages.update(m => [...m, { 
            text: res.datos!.respuesta!, 
            isAi: true, 
            time: new Date() 
          }]);
        }
      },
      error: (err) => {
        this.isLoading.set(false);
        this.messages.update(m => [...m, { text: 'Error in AI communication.', isAi: true, time: new Date() }]);
      }
    });
  }
}
