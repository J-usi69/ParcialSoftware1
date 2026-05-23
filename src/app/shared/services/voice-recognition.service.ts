import { Injectable, NgZone, signal } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class VoiceRecognitionService {
  recognition: any;
  isListening = signal<boolean>(false);
  transcript = signal<string>('');
  private interimTranscript = '';
  private finalizedPhrases: { [index: number]: string } = {};

  constructor(private zone: NgZone) {
    this.init();
  }

  init() {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = true;
      this.recognition.interimResults = true;
      this.recognition.lang = 'es-ES'; // Default language

      this.recognition.onstart = () => {
        this.zone.run(() => {
          this.isListening.set(true);
        });
      };

      this.recognition.onresult = (event: any) => {
        let interim = '';

        // Almacenar cada segmento finalizado bajo su índice absoluto único del evento.
        // Esto evita duplicados ya que sobreescribe en lugar de concatenar si el móvil re-envía el mismo índice.
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const resultText = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            this.finalizedPhrases[i] = resultText.trim();
          } else {
            interim += resultText;
          }
        }

        // Reconstruir la transcripción combinada de manera ordenada a partir del diccionario único
        const allFinal = Object.keys(this.finalizedPhrases)
          .map(Number)
          .sort((a, b) => a - b)
          .map(idx => this.finalizedPhrases[idx])
          .join(' ');

        this.zone.run(() => {
          this.transcript.set(allFinal);
          this.interimTranscript = interim;
        });
      };

      this.recognition.onerror = (event: any) => {
        console.error('Speech recognition error', event.error);
        this.zone.run(() => {
          this.isListening.set(false);
        });
      };

      this.recognition.onend = () => {
        this.zone.run(() => {
          this.isListening.set(false);
        });
      };
    } else {
      console.warn('Speech Recognition API no soportada en este navegador.');
    }
  }

  start() {
    if (!this.recognition) return;
    this.clear(); // Limpiar transcripciones anteriores
    this.isListening.set(true);
    this.recognition.start();
  }

  stop() {
    if (!this.recognition) return;
    this.recognition.stop();
  }

  clear() {
    this.transcript.set('');
    this.interimTranscript = '';
    this.finalizedPhrases = {};
  }

  getInterim() {
    return this.interimTranscript;
  }
}
