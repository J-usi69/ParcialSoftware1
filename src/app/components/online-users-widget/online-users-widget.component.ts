import { Component, computed, input, signal } from '@angular/core';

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
      class="ouw"
      [class.ouw--expanded]="expanded()"
      (mouseenter)="expanded.set(true)"
      (mouseleave)="expanded.set(false)">

      <!-- Collapsed: stacked avatars -->
      <div class="ouw__collapsed" [class.ouw__collapsed--hidden]="expanded()">
        <div class="ouw__avatar-stack">
          @for (user of visibleAvatars(); track user.username) {
            <div
              class="ouw__avatar"
              [title]="user.nombreCompleto"
              [style.z-index]="10 - $index">
              @if (user.avatarUrl) {
                <img [src]="user.avatarUrl" [alt]="user.nombreCompleto" class="ouw__avatar-img" />
              } @else {
                <span class="ouw__avatar-initials">{{ getInitials(user.nombreCompleto) }}</span>
              }
              <span class="ouw__avatar-dot"></span>
            </div>
          }
        </div>
        @if (overflowCount() > 0) {
          <div class="ouw__overflow-badge">+{{ overflowCount() }}</div>
        }
        <div class="ouw__total-badge">{{ totalOnline() }}</div>
      </div>

      <!-- Expanded: full list -->
      <div class="ouw__expanded-panel" [class.ouw__expanded-panel--visible]="expanded()">
        <div class="ouw__panel-header">
          <span class="ouw__panel-title">ONLINE_</span>
          <span class="ouw__panel-count">{{ totalOnline() }}</span>
        </div>
        <div class="ouw__panel-list">
          @for (user of users(); track user.username) {
            <div class="ouw__panel-user">
              <div class="ouw__panel-avatar">
                @if (user.avatarUrl) {
                  <img [src]="user.avatarUrl" [alt]="user.nombreCompleto" class="ouw__panel-avatar-img" />
                } @else {
                  <span class="ouw__panel-avatar-initials">{{ getInitials(user.nombreCompleto) }}</span>
                }
                <span class="ouw__panel-dot"></span>
              </div>
              <div class="ouw__panel-info">
                <span class="ouw__panel-name">{{ user.nombreCompleto }}</span>
                <span class="ouw__panel-role">{{ user.departamento }}</span>
              </div>
            </div>
          } @empty {
            <div class="ouw__panel-empty">SIN_USUARIOS_ONLINE</div>
          }
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host {
      position: fixed;
      bottom: 1.5rem;
      left: 1.5rem;
      z-index: 45;
    }

    .ouw {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      transition: all 200ms ease;
    }

    /* ---- COLLAPSED STATE ---- */
    .ouw__collapsed {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      transition: opacity 150ms ease;
    }

    .ouw__collapsed--hidden {
      opacity: 0;
      pointer-events: none;
      position: absolute;
    }

    .ouw__avatar-stack {
      display: flex;
      flex-direction: row-reverse;
    }

    .ouw__avatar {
      position: relative;
      width: 2rem;
      height: 2rem;
      border: 2px solid #0f172a;
      background: #e2e8f0;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-left: -0.5rem;
      overflow: hidden;
      box-shadow: 2px 2px 0 0 #1e293b;
      transition: transform 120ms ease;
    }

    .ouw__avatar:hover {
      transform: translateY(-3px);
    }

    .ouw__avatar:last-child {
      margin-left: 0;
    }

    .ouw__avatar-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .ouw__avatar-initials {
      font-size: 0.55rem;
      font-weight: 900;
      color: #0f172a;
      text-transform: uppercase;
    }

    .ouw__avatar-dot {
      position: absolute;
      bottom: 1px;
      right: 1px;
      width: 6px;
      height: 6px;
      background: #22c55e;
      border: 1px solid #0f172a;
    }

    .ouw__overflow-badge {
      border: 2px solid #0f172a;
      background: #f1f5f9;
      padding: 0.15rem 0.35rem;
      font-size: 0.55rem;
      font-weight: 900;
      color: #0f172a;
      box-shadow: 2px 2px 0 0 #1e293b;
    }

    .ouw__total-badge {
      border: 2px solid #0f172a;
      background: #0f172a;
      color: #ffffff;
      padding: 0.15rem 0.4rem;
      font-size: 0.6rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      box-shadow: 2px 2px 0 0 #2563eb;
      min-width: 1.5rem;
      text-align: center;
    }

    /* ---- EXPANDED STATE ---- */
    .ouw__expanded-panel {
      display: none;
      width: 14rem;
      border: 2px solid #0f172a;
      background: #ffffff;
      box-shadow: 6px 6px 0 0 #1e293b;
      max-height: 16rem;
      overflow: hidden;
    }

    .ouw__expanded-panel--visible {
      display: block;
      animation: ouw-slide-up 180ms ease-out;
    }

    @keyframes ouw-slide-up {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    .ouw__panel-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.5rem 0.75rem;
      border-bottom: 2px solid #0f172a;
      background: #0f172a;
    }

    .ouw__panel-title {
      font-size: 0.6rem;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.2em;
      color: #ffffff;
    }

    .ouw__panel-count {
      font-size: 0.6rem;
      font-weight: 900;
      color: #22c55e;
      font-variant-numeric: tabular-nums;
    }

    .ouw__panel-list {
      max-height: 13rem;
      overflow-y: auto;
    }

    .ouw__panel-user {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.4rem 0.75rem;
      border-bottom: 1px solid #e2e8f0;
      transition: background 100ms ease;
    }

    .ouw__panel-user:last-child {
      border-bottom: none;
    }

    .ouw__panel-user:hover {
      background: #f8fafc;
    }

    .ouw__panel-avatar {
      position: relative;
      width: 1.5rem;
      height: 1.5rem;
      border: 1.5px solid #0f172a;
      background: #e2e8f0;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      flex-shrink: 0;
    }

    .ouw__panel-avatar-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .ouw__panel-avatar-initials {
      font-size: 0.45rem;
      font-weight: 900;
      color: #0f172a;
      text-transform: uppercase;
    }

    .ouw__panel-dot {
      position: absolute;
      bottom: 0;
      right: 0;
      width: 5px;
      height: 5px;
      background: #22c55e;
      border: 1px solid #0f172a;
    }

    .ouw__panel-info {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .ouw__panel-name {
      font-size: 0.625rem;
      font-weight: 700;
      color: #0f172a;
      text-transform: uppercase;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ouw__panel-role {
      font-size: 0.5rem;
      font-weight: 600;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .ouw__panel-empty {
      padding: 1rem 0.75rem;
      font-size: 0.6rem;
      font-weight: 700;
      text-transform: uppercase;
      color: #94a3b8;
      text-align: center;
    }
  `]
})
export class OnlineUsersWidgetComponent {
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
