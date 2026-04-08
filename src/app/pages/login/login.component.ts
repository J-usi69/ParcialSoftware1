import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../auth/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './login.component.html'
})
export class LoginComponent {
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);

  form = this.fb.group({
    username: ['', Validators.required],
    password: ['', Validators.required]
  });

  isSubmitting = false;
  errorMsg = '';

  onSubmit() {
    if (this.form.invalid) return;

    this.isSubmitting = true;
    this.errorMsg = '';

    const credentials = {
      username: (this.form.value.username || '').trim(),
      password: (this.form.value.password || '').trim()
    };

    this.authService.login(credentials).subscribe({
      next: () => {
        this.isSubmitting = false;
        this.router.navigate(['/']);
      },
      error: (err) => {
        this.isSubmitting = false;
        let errorMessage = 'Error desconocido';
        
        if (err.error && err.error.mensaje) {
          // Si el servidor mandó un JSON con { mensaje: ... } (ej: 403 Forbidden)
          errorMessage = err.error.mensaje;
        } else if (err.message) {
          // Si es un Error lanzado manualmente en el map o error genérico
          errorMessage = err.message;
        }
        
        this.errorMsg = `SYS_ERROR: ${errorMessage}`;
        console.error('Login Payload/Error:', err);
      }
    });
  }
}
