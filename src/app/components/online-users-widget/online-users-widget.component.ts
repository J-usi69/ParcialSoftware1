import { Component, computed, inject, input, signal } from '@angular/core';
import { BASE_PATH } from '../../api/variables';

export interface OnlineUser {
  username: string;
  nombreCompleto: string;
  rol: string;
  departamento: string;
  avatarUrl?: string;
  ultimoLatido?: string;
}

/**
 * Floating widget that shows online users as stacked avatars.
 * Non-invasive: sits in the bottom-right corner above the chat widget.
 * Hover to expand and see details.
 */
@Component({
  selector: 'app-online-users-widget',
  standalone: true,
  template: `
    <div
      class="group fixed bottom-[6rem] left-6 z-40 flex flex-col items-start transition-all duration-300"
      (mouseenter)="expanded.set(true)"
      (mouseleave)="expanded.set(false)"
    >
      <!-- Collapsed State: Avatars -->
      <div 
        class="flex items-center gap-2"
        [class.opacity-0]="expanded()"
        [class.pointer-events-none]="expanded()"
        [class.absolute]="expanded()"
        style="transition: opacity 150ms ease;"
      >
        <div class="flex">
          @for (user of visibleAvatars(); track user.username) {
            <div
              class="relative -ml-3 flex h-10 w-10 items-center justify-center border-2 border-slate-900 bg-white overflow-hidden shadow-[2px_2px_0_0_var(--theme-border-text-color)] transition-transform duration-200 hover:-translate-y-1"
              [title]="user.nombreCompleto"
              [style.z-index]="10 - $index"
            >
              @if (user.avatarUrl) {
                <img [src]="user.avatarUrl.startsWith('http') ? user.avatarUrl : basePath + user.avatarUrl" [alt]="user.nombreCompleto" class="h-full w-full object-cover" />
              } @else {
                <span class="text-[10px] font-black uppercase text-slate-900">{{ getInitials(user.nombreCompleto) }}</span>
              }
              <span class="absolute bottom-0 right-0 h-2 w-2 border border-slate-900 bg-emerald-500 animate-pulse"></span>
            </div>
          }
        </div>
        
        @if (overflowCount() > 0) {
          <div class="border-2 border-slate-900 bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-900 shadow-[2px_2px_0_0_var(--theme-border-text-color)]">
            +{{ overflowCount() }}
          </div>
        }
        
        <div class="flex items-center gap-2 border-2 border-slate-900 bg-emerald-400 px-3 py-1.5 shadow-[4px_4px_0_0_var(--theme-border-text-color)]">
          <span class="relative flex h-2 w-2">
            <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-100 opacity-75"></span>
            <span class="relative inline-flex rounded-full h-2 w-2 bg-emerald-800"></span>
          </span>
          <span class="font-mono text-xs font-black text-slate-900">{{ totalOnline() }}</span>
        </div>
      </div>

      <!-- Expanded State: Full Panel -->
      <div 
        class="w-64 border-4 border-slate-900 bg-white shadow-[8px_8px_0_0_var(--theme-border-text-color)] transition-all duration-200 origin-bottom-left"
        [class.opacity-0]="!expanded()"
        [class.scale-95]="!expanded()"
        [class.pointer-events-none]="!expanded()"
        [class.absolute]="!expanded()"
      >
        <div class="flex items-center justify-between border-b-4 border-slate-900 bg-slate-900 px-4 py-3 text-white">
          <div class="flex items-center gap-2">
            <div class="h-3 w-3 bg-emerald-500 animate-pulse"></div>
            <span class="text-xs font-black tracking-widest uppercase">SYS.ONLINE</span>
          </div>
          <span class="font-mono text-xs font-bold text-emerald-400">[{{ totalOnline() }}]</span>
        </div>

        <div class="max-h-60 overflow-y-auto bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0IiBoZWlnaHQ9IjQiPgo8cmVjdCB3aWR0aD0iNCIgaGVpZ2h0PSI0IiBmaWxsPSIjZmZmIi8+CjxyZWN0IHdpZHRoPSIxIiBoZWlnaHQ9IjEiIGZpbGw9IiNlMmU4ZjAiLz4KPC9zdmc+')]">
          <div class="flex flex-col">
            @for (user of users(); track user.username) {
              <div class="group flex items-center gap-3 border-b-2 border-slate-200 bg-white p-3 hover:bg-slate-50 transition-colors">
                <div class="relative flex h-8 w-8 shrink-0 items-center justify-center border-2 border-slate-900 bg-slate-100 group-hover:-translate-y-0.5 transition-transform">
                  @if (user.avatarUrl) {
                    <img [src]="user.avatarUrl.startsWith('http') ? user.avatarUrl : basePath + user.avatarUrl" [alt]="user.nombreCompleto" class="h-full w-full object-cover" />
                  } @else {
                    <span class="text-[9px] font-black uppercase text-slate-900">{{ getInitials(user.nombreCompleto) }}</span>
                  }
                  <span class="absolute -bottom-1 -right-1 h-2.5 w-2.5 border-2 border-slate-900 bg-emerald-500"></span>
                </div>
                <div class="flex min-w-0 flex-col">
                  <span class="truncate text-[11px] font-black uppercase text-slate-900">{{ user.nombreCompleto }}</span>
                  <span class="text-[9px] font-bold uppercase tracking-widest text-slate-500">{{ user.rol }}</span>
                </div>
              </div>
            } @empty {
              <div class="p-6 text-center text-[10px] font-black uppercase tracking-widest text-slate-400">
                NO_SIGNALS_DETECTED
              </div>
            }
          </div>
        </div>
      </div>
    </div>
  `
})
export class OnlineUsersWidgetComponent {
  basePath = inject(BASE_PATH);
  users = input<OnlineUser[]>([]);
  totalOnline = input<number>(0);

  expanded = signal(false);

  private readonly MAX_VISIBLE_AVATARS = 4;

  visibleAvatars = computed(() =>
    this.users().slice(0, this.MAX_VISIBLE_AVATARS)
  );

  overflowCount = computed(() =>
    Math.max(0, this.users().length - this.MAX_VISIBLE_AVATARS)
  );

  getInitials(name: string): string {
    if (!name) return '?';
    return name
      .split(' ')
      .map(w => w[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }
}
