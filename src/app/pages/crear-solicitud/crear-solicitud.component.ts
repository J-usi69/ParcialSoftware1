import { Component, inject, OnInit, signal, computed } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { WorkflowDepartamentalService } from '../../api/api/workflowDepartamental.service';
import { CrearSolicitudRequest } from '../../api/model/crearSolicitudRequest';
import { AuthService } from '../../auth/auth.service';
import { WorkflowSupportService } from '../../workflow/workflow-support.service';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { BASE_PATH } from '../../api/variables';

@Component({
  selector: 'app-crear-solicitud',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, DatePipe],
  templateUrl: './crear-solicitud.component.html'
})
export class CrearSolicitudComponent implements OnInit {
  private fb = inject(FormBuilder);
  private workflowService = inject(WorkflowDepartamentalService);
  private router = inject(Router);
  private authService = inject(AuthService);
  private workflowSupportService = inject(WorkflowSupportService);
  private http = inject(HttpClient);
  private basePath = inject(BASE_PATH);

  private readonly fallbackDepartamentos = ['Sistemas', 'Ventas', 'Recursos Humanos'];
  departamentosCatalogo = this.fallbackDepartamentos;
  submitError = '';

  /** SLA hours by priority */
  readonly SLA_HORAS: Record<string, number> = {
    URGENTE: 4,
    ALTA: 8,
    MEDIA: 24,
    BAJA: 72
  };

  form = this.fb.nonNullable.group({
    titulo: this.fb.nonNullable.control('', [Validators.required, Validators.minLength(5), Validators.maxLength(200)]),
    descripcion: this.fb.nonNullable.control('', [Validators.required, Validators.minLength(10), Validators.maxLength(2000)]),
    prioridad: this.fb.nonNullable.control('MEDIA' as CrearSolicitudRequest.PrioridadEnum, Validators.required),
    departamentoDestino: this.fb.nonNullable.control('Sistemas', Validators.required)
  });

  isSubmitting = false;

  /** File upload state */
  archivosSeleccionados = signal<File[]>([]);
  errorArchivo = signal<string | null>(null);

  readonly MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
  readonly TIPOS_PERMITIDOS = [
    'application/pdf',
    'image/png',
    'image/jpeg',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain'
  ];

  totalSize = computed(() =>
    this.archivosSeleccionados().reduce((sum, f) => sum + f.size, 0)
  );

  /** SLA preview based on selected priority */
  slaPreview = signal<{ horas: number; fechaLimite: Date; etiqueta: string }>({
    horas: 24,
    fechaLimite: new Date(Date.now() + 24 * 3600 * 1000),
    etiqueta: '1 día'
  });

  ngOnInit() {
    this.cargarCatalogoDepartamentos();
    this.sincronizarDepartamentoPredeterminado();

    // Actualizar preview de SLA reactivamente cuando cambia la prioridad
    this.form.controls.prioridad.valueChanges.subscribe((prioridad) => {
      const horas = this.SLA_HORAS[prioridad] ?? 24;
      const limite = new Date(Date.now() + horas * 3600 * 1000);
      this.slaPreview.set({
        horas,
        fechaLimite: limite,
        etiqueta: this.formatearFechaRelativa(horas)
      });
    });
    
    // Disparar valor inicial
    const valInicial = this.form.controls.prioridad.value;
    this.form.controls.prioridad.setValue(valInicial, { emitEvent: true });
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

  /** Handle file input change */
  onFilesSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files) return;

    this.errorArchivo.set(null);
    const nuevosArchivos = Array.from(input.files);
    const actuales = this.archivosSeleccionados();

    for (const archivo of nuevosArchivos) {
      if (archivo.size > this.MAX_FILE_SIZE) {
        this.errorArchivo.set(`"${archivo.name}" excede el límite de 10MB`);
        return;
      }

      if (!this.TIPOS_PERMITIDOS.includes(archivo.type)) {
        this.errorArchivo.set(`"${archivo.name}" no es un tipo permitido. Usa PDF, imágenes, Word, Excel o texto.`);
        return;
      }
    }

    this.archivosSeleccionados.set([...actuales, ...nuevosArchivos]);
    input.value = ''; // Reset input
  }

  /** Remove a file from the selection */
  removeFile(index: number) {
    const current = this.archivosSeleccionados();
    this.archivosSeleccionados.set(current.filter((_, i) => i !== index));
    this.errorArchivo.set(null);
  }

  /** Format file size for display */
  formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  /** Get file type icon label */
  getFileTypeLabel(type: string): string {
    if (type.includes('pdf')) return 'PDF';
    if (type.includes('image')) return 'IMG';
    if (type.includes('word') || type.includes('document')) return 'DOC';
    if (type.includes('sheet') || type.includes('excel')) return 'XLS';
    return 'TXT';
  }

  private formatearFechaRelativa(horas: number): string {
    if (horas < 24) return `${horas} horas`;
    const dias = Math.floor(horas / 24);
    const horasRestantes = horas % 24;
    if (horasRestantes === 0) return `${dias} día${dias > 1 ? 's' : ''}`;
    return `${dias}d ${horasRestantes}h`;
  }

  onSubmit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitError = '';
    this.isSubmitting = true;
    const raw = this.form.getRawValue();

    const archivos = this.archivosSeleccionados();

    if (archivos.length > 0) {
      // Use multipart endpoint
      this.enviarConArchivos(raw, archivos);
    } else {
      // Use JSON endpoint
      this.enviarSinArchivos(raw);
    }
  }

  private enviarSinArchivos(raw: { titulo: string; descripcion: string; prioridad: CrearSolicitudRequest.PrioridadEnum; departamentoDestino: string }) {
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

  private enviarConArchivos(raw: { titulo: string; descripcion: string; prioridad: CrearSolicitudRequest.PrioridadEnum; departamentoDestino: string }, archivos: File[]) {
    const user = this.authService.currentUser();
    if (!user) return;

    const formData = new FormData();

    // Add JSON as blob
    const solicitudJson = JSON.stringify({
      titulo: raw.titulo.trim(),
      descripcion: raw.descripcion.trim(),
      prioridad: raw.prioridad,
      departamentoDestino: raw.departamentoDestino
    });
    formData.append('solicitud', new Blob([solicitudJson], { type: 'application/json' }));

    // Add files
    for (const archivo of archivos) {
      formData.append('archivos', archivo);
    }

    const headers = new HttpHeaders({
      'X-Usuario': user.username,
      'X-Rol': user.rol,
      'X-Departamento': user.departamento
    });

    const url = `${this.basePath}/api/v1/workflows/con-archivos`;
    this.http.post<any>(url, formData, { headers }).subscribe({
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
