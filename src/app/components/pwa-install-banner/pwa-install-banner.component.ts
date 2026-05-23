import { Component, HostListener, signal } from '@angular/core';

@Component({
  selector: 'app-pwa-install-banner',
  standalone: true,
  template: `
    @if (showBanner()) {
      <!-- Mobile: Bottom sheet style. Desktop: Bottom-right toast -->
      <div class="fixed z-[100] pwa-banner-position animate-fade-in-up">
        <div class="border-2 border-slate-900 bg-emerald-50 p-3 sm:p-4 shadow-[4px_4px_0_0_var(--theme-primary-color)] sm:shadow-[6px_6px_0_0_var(--theme-primary-color)] flex flex-col gap-2 sm:gap-3">
          
          <!-- Header -->
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-2">
              <span class="relative flex h-3 w-3 shrink-0">
                <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span class="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
              </span>
              <h3 class="text-[10px] sm:text-xs font-black uppercase tracking-widest text-slate-900">
                WORKFLOW.SYS APP
              </h3>
            </div>
            
            <button (click)="dismiss()" class="text-slate-500 hover:text-slate-900 transition-colors shrink-0 p-1" aria-label="Cerrar banner">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" stroke-linejoin="miter"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
          </div>
          
          <!-- Body -->
          <p class="text-[10px] sm:text-xs font-mono text-slate-700 leading-relaxed">
            [SISTEMA] Instala la app para acceso nativo.
          </p>

          <!-- Action -->
          <button (click)="install()" class="w-full border-2 border-slate-900 bg-emerald-500 px-3 sm:px-4 py-2 font-mono text-[10px] sm:text-xs font-bold uppercase text-slate-900 hover:bg-slate-900 hover:text-white transition-all shadow-[2px_2px_0_0_var(--theme-primary-color)] active:translate-y-[2px] active:shadow-none">
            [INSTALAR AHORA]
          </button>
        </div>
      </div>
    }
  `,
  styles: [`
    :host {
      display: block;
    }
    
    /* Mobile: full-width bottom sheet */
    .pwa-banner-position {
      bottom: 0;
      left: 0;
      right: 0;
      padding: 8px;
    }
    
    /* Desktop: bottom-right toast */
    @media (min-width: 640px) {
      .pwa-banner-position {
        bottom: 24px;
        right: 24px;
        left: auto;
        padding: 0;
        max-width: 340px;
      }
    }
    
    @keyframes fadeInUp {
      from {
        opacity: 0;
        transform: translateY(20px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
    
    .animate-fade-in-up {
      animation: fadeInUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
  `]
})
export class PwaInstallBannerComponent {
  private deferredPrompt: any;
  showBanner = signal(false);
  isIos = signal(false);

  ngOnInit() {
    // Delay slightly to ensure reliable detection
    setTimeout(() => {
      if (typeof window !== 'undefined' && window.localStorage.getItem('WF_PWA_BANNER_DISMISSED') === '1') {
        return; // Manually dismissed by user
      }

      const isStandalone = window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && (navigator as any).standalone);
      if (isStandalone) {
        return; // Ya está instalada
      }

      const ua = window.navigator.userAgent.toLowerCase();
      const isIosDevice = /iphone|ipad|ipod/.test(ua);
      const isMobile = /mobile|android/.test(ua);

      if (isIosDevice) {
        this.isIos.set(true);
        this.showBanner.set(true);
      } else if (isMobile) {
        // En Android a veces el evento tarda o no se dispara en modo debug
        // Mostramos el banner manualmente si es móvil y no está instalada
        this.showBanner.set(true);
      }
    }, 1500);
  }

  @HostListener('window:beforeinstallprompt', ['$event'])
  onbeforeinstallprompt(e: Event) {
    if (typeof window !== 'undefined' && window.localStorage.getItem('WF_PWA_BANNER_DISMISSED') === '1') {
      return;
    }
    // Prevent the mini-infobar from appearing on mobile
    e.preventDefault();
    // Stash the event so it can be triggered later.
    this.deferredPrompt = e;
    // Update UI notify the user they can install the PWA
    this.showBanner.set(true);
  }

  install() {
    if (this.isIos()) {
      // iOS no soporta el prompt programático, indicamos al usuario qué hacer
      alert('Para instalar en iOS: Toca el icono de "Compartir" en la barra inferior y luego selecciona "Añadir a la pantalla de inicio".');
      return;
    }

    // Hide the app provided install promotion
    this.showBanner.set(false);
    // Show the install prompt
    if (this.deferredPrompt) {
      this.deferredPrompt.prompt();
      // Wait for the user to respond to the prompt
      this.deferredPrompt.userChoice.then((choiceResult: { outcome: string }) => {
        if (choiceResult.outcome === 'accepted') {
          console.log('User accepted the install prompt');
        } else {
          console.log('User dismissed the install prompt');
        }
        this.deferredPrompt = null;
      });
    } else {
      // Si el botón se pulsó por el fallback (sin evento) y estamos en Android
      alert('Para instalar la aplicación, abre el menú de opciones de tu navegador (tres puntos) y selecciona "Instalar aplicación" o "Añadir a la pantalla principal".');
    }
  }

  dismiss() {
    this.showBanner.set(false);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('WF_PWA_BANNER_DISMISSED', '1');
    }
  }
}
