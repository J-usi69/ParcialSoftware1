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

  form = this.fb.group({
    titulo: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(200)]],
    descripcion: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(2000)]],
    prioridad: ['MEDIA' as CrearSolicitudRequest.PrioridadEnum, Validators.required],
    departamentoDestino: ['Sistemas', Validators.required]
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
    if (this.form.invalid) return;
    
    this.isSubmitting = true;
    const request = this.form.value as CrearSolicitudRequest;
    
    this.workflowService.crearSolicitud(request).subscribe({
      next: () => {
        this.isSubmitting = false;
        this.router.navigate(['/']);
      },
      error: (err) => {
        this.isSubmitting = false;
        console.error('Error al crear', err);
      }
    });
  }
}
