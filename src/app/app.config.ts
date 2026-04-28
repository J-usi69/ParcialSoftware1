import { ApplicationConfig, provideBrowserGlobalErrorListeners, isDevMode, importProvidersFrom } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { LucideAngularModule, Play, Square, CheckCircle, HelpCircle, Layers, Clock, Mail, Plus, Maximize, Trash2, ArrowLeft, Columns, X, Blocks, GripVertical, SlidersHorizontal, Pointer, CloudDownload, ExternalLink, Sparkles, FileText, Search, Check } from 'lucide-angular';

import { routes } from './app.routes';
import { BASE_PATH } from './api/variables';
import { authInterceptor } from './auth/auth.interceptor';
import { provideServiceWorker } from '@angular/service-worker';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),
    importProvidersFrom(LucideAngularModule.pick({ Play, Square, CheckCircle, HelpCircle, Layers, Clock, Mail, Plus, Maximize, Trash2, ArrowLeft, Columns, X, Blocks, GripVertical, SlidersHorizontal, Pointer, CloudDownload, ExternalLink, Sparkles, FileText, Search, Check })),
    { provide: BASE_PATH, useValue: 'https://workflow-backend-391536979105.us-central1.run.app' }, provideServiceWorker('ngsw-worker.js', {
            enabled: !isDevMode(),
            registrationStrategy: 'registerWhenStable:30000'
          })
  ]
};
