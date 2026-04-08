import { Component, inject, signal } from '@angular/core';
import { RouterOutlet, Router, RouterLink } from '@angular/router';
import { ChatWidgetComponent } from './components/chat-widget/chat-widget.component';
import { AuthService } from './auth/auth.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, ChatWidgetComponent],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  authService = inject(AuthService);
  router = inject(Router);
  
  protected readonly title = signal('workflow-frontend-angular');

  logout() {
    this.authService.logout();
    this.router.navigate(['/login']);
  }
}
