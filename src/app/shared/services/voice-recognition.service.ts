import { Injectable, NgZone, signal } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class VoiceRecognitionService {
  recognition: any;
  isListening = signal<boolean>(false);
  transcript = signal<string>('');
  private interimTranscript = '';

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
        let final = '';
        let interim = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            final += event.results[i][0].transcript;
          } else {
            interim += event.results[i][0].transcript;
          }
        }

        this.zone.run(() => {
          if (final) {
            this.transcript.update(prev => prev ? prev + ' ' + final.trim() : final.trim());
          }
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
  }

  getInterim() {
    return this.interimTranscript;
  }
}
