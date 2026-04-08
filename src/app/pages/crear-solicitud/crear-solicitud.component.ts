import { Component, inject, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { WorkflowDepartamentalService } from '../../api/api/workflowDepartamental.service';
import { CrearSolicitudRequest } from '../../api/model/crearSolicitudRequest';
import { AuthService } from '../../auth/auth.service';
import { WorkflowSupportService } from '../../workflow/workflow-support.service';

@Component({
  selector: 'app-crear-solicitud',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './crear-solicitud.component.html'
})
export class CrearSolicitudComponent implements OnInit {
  private fb = inject(FormBuilder);
  private workflowService = inject(WorkflowDepartamentalService);
  private router = inject(Router);
  private authService = inject(AuthService);
  private workflowSupportService = inject(WorkflowSupportService);

  private readonly fallbackDepartamentos = ['Sistemas', 'Ventas', 'Recursos Humanos'];
  departamentosCatalogo = this.fallbackDepartamentos;
  submitError = '';

  form = this.fb.nonNullable.group({
    titulo: this.fb.nonNullable.control('', [Validators.required, Validators.minLength(5), Validators.maxLength(200)]),
    descripcion: this.fb.nonNullable.control('', [Validators.required, Validators.minLength(10), Validators.maxLength(2000)]),
    prioridad: this.fb.nonNullable.control('MEDIA' as CrearSolicitudRequest.PrioridadEnum, Validators.required),
    departamentoDestino: this.fb.nonNullable.control('Sistemas', Validators.required)
  });

  isSubmitting = false;

  ngOnInit() {
    this.cargarCatalogoDepartamentos();
    this.sincronizarDepartamentoPredeterminado();
  }

  private cargarCatalogoDepartamentos() {
    this.workflowSupportService.obtenerCatalogoDepartamentos().subscribe({
      next: (catalogo) => {
        if (catalogo.length > 0) {
          this.departamentosCatalogo = catalogo;
          this.sincronizarDepartamentoPredeterminado();
        }
      },
      error: () => {
        this.departamentosCatalogo = this.fallbackDepartamentos;
        this.sincronizarDepartamentoPredeterminado();
      }
    });
  }

  private sincronizarDepartamentoPredeterminado() {
    const user = this.authService.currentUser();
    const catalogo = this.departamentosCatalogo;

    const sugerido = user && catalogo.includes(user.departamento)
      ? user.departamento
      : catalogo[0];

    this.form.patchValue({ departamentoDestino: sugerido || 'Sistemas' });
  }

  onSubmit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitError = '';
    this.isSubmitting = true;
    const raw = this.form.getRawValue();
    const request: CrearSolicitudRequest = {
      titulo: raw.titulo.trim(),
      descripcion: raw.descripcion.trim(),
      prioridad: raw.prioridad,
      departamentoDestino: raw.departamentoDestino
    };
    
    this.workflowService.crearSolicitud(request).subscribe({
      next: (res) => {
        this.isSubmitting = false;

        if (res.datos?.id) {
          this.router.navigate(['/detalle', res.datos.id]);
          return;
        }

        this.router.navigate(['/']);
      },
      error: (err) => {
        this.isSubmitting = false;
        this.submitError = this.extraerMensajeError(err);
      }
    });
  }

  private extraerMensajeError(err: unknown): string {
    const fallback = 'No se pudo crear la solicitud. Revisa los datos e intenta nuevamente.';

    if (!err || typeof err !== 'object') {
      return fallback;
    }

    const candidato = err as {
      error?: { mensaje?: string; errores?: Record<string, string[]> };
      message?: string;
    };

    if (candidato.error?.mensaje) {
      return candidato.error.mensaje;
    }

    if (candidato.error?.errores) {
      const firstKey = Object.keys(candidato.error.errores)[0];
      if (firstKey && candidato.error.errores[firstKey]?.length) {
        return candidato.error.errores[firstKey][0];
      }
    }

    if (candidato.message) {
      return candidato.message;
    }

    return fallback;
  }
}
