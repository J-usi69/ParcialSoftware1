import { Component, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminDepartamentosService, Departamento } from '../../admin/admin-departamentos.service';

@Component({
  selector: 'app-admin-departamentos',
  standalone: true,
  imports: [RouterLink, ReactiveFormsModule],
  template: `
    <div class="mx-auto max-w-5xl flex flex-col gap-8 pb-12">

      <!-- Page Header -->
      <div class="flex flex-col gap-3 border-b-2 border-slate-900 pb-4">
        <button class="w-fit text-xs font-bold uppercase tracking-wider text-slate-500 hover:text-slate-900 transition-colors" [routerLink]="['/']">
          ← BACK_TO_SYS
        </button>
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <div class="h-4 w-4 bg-blue-500 border-2 border-slate-900"></div>
            <h2 class="text-2xl font-black uppercase tracking-widest text-slate-900">DEPT_ADMIN_PANEL_</h2>
          </div>
          <div class="flex items-center gap-3">
            <span class="text-[10px] font-mono border border-emerald-400 bg-emerald-50 px-3 py-1 text-emerald-700">
              ACTIVOS: {{ activos() }}
            </span>
            <span class="text-[10px] font-mono border border-amber-400 bg-amber-50 px-3 py-1 text-amber-700">
              INACTIVOS: {{ inactivos() }}
            </span>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-8">

        <!-- Create/Edit Form -->
        <div class="border-2 border-slate-900 bg-white p-6 shadow-[8px_8px_0_0_var(--theme-border-text-color)] h-fit">
          <h3 class="text-xs font-black uppercase tracking-widest text-slate-900 border-b-2 border-slate-100 pb-2 mb-4">
            {{ editingId() ? 'EDIT_DEPT_' : 'CREATE_DEPT_' }}
          </h3>

          <form [formGroup]="form" (ngSubmit)="onSubmit()" class="flex flex-col gap-4">
            <div class="flex flex-col gap-2">
              <label class="text-[10px] font-bold text-slate-700 uppercase tracking-widest">NOMBRE_</label>
              <input
                type="text"
                formControlName="nombre"
                class="border-2 border-slate-900 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600 transition-all"
                placeholder="Ej: Recursos Humanos"
              />
              @if (form.controls.nombre.invalid && form.controls.nombre.touched) {
                <span class="text-[9px] text-red-600 font-mono">Nombre requerido (mín. 2 chars)</span>
              }
            </div>

            <div class="flex flex-col gap-2">
              <label class="text-[10px] font-bold text-slate-700 uppercase tracking-widest">
                DESCRIPCION_ <span class="text-slate-400 font-normal normal-case">(opcional)</span>
              </label>
              <textarea
                formControlName="descripcion"
                rows="3"
                class="border-2 border-slate-900 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600 transition-all resize-none"
                placeholder="Descripcion del departamento..."
              ></textarea>
            </div>

            @if (mensajeError()) {
              <div class="border-l-4 border-red-500 bg-red-50 px-3 py-2 text-[10px] font-mono font-bold text-red-700">
                {{ mensajeError() }}
              </div>
            }
            @if (mensajeExito()) {
              <div class="border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2 text-[10px] font-mono font-bold text-emerald-700">
                {{ mensajeExito() }}
              </div>
            }

            <div class="flex gap-2">
              <button
                type="submit"
                [disabled]="form.invalid || isSaving()"
                class="flex-1 border-2 border-slate-900 bg-slate-900 px-4 py-2.5 text-[10px] font-black uppercase tracking-widest text-white transition-all hover:bg-md-blue hover:border-md-blue disabled:opacity-50 flex items-center justify-center gap-2"
                [style.--md-blue]="editingId() ? '#3b82f6' : '#22c55e'"
              >
                @if (isSaving()) {
                  <span class="h-2 w-2 bg-white animate-pulse inline-block"></span>
                  GURADANDO...
                } @else {
                  {{ editingId() ? '✓ UPDATE_DEPT' : '+ CREATE_DEPT' }}
                }
              </button>
              
              @if (editingId()) {
                <button
                  type="button"
                  (click)="cancelarEdicion()"
                  class="border-2 border-slate-300 bg-white px-3 py-2.5 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:bg-slate-50 transition-all"
                >
                  X
                </button>
              }
            </div>
          </form>

          <!-- Info box -->
          <div class="mt-6 border border-amber-300 bg-amber-50 p-3">
            <p class="text-[9px] font-mono text-amber-800 leading-relaxed">
              <span class="font-black">SMART DELETE:</span> Si un departamento tiene tareas en el sistema, se
              <span class="font-black">desactiva</span> (ya no aparece en nuevas solicitudes pero sus datos se conservan).
              Si no tiene tareas, se elimina permanentemente.
            </p>
          </div>
        </div>

        <!-- Departments Table -->
        <div class="border-2 border-slate-900 bg-white shadow-[8px_8px_0_0_var(--theme-border-text-color)] overflow-hidden">
          <div class="border-b-2 border-slate-900 bg-slate-900 px-4 py-3 flex items-center justify-between">
            <span class="text-[10px] font-bold uppercase tracking-widest text-white">DEPTS_REGISTRY_</span>
            <span class="text-[9px] font-mono text-slate-400">SOLO ADMIN PUEDE GESTIONAR</span>
          </div>

          <!-- Action feedback banner -->
          @if (actionMessage()) {
            <div
              class="border-b-2 px-4 py-3 text-[10px] font-mono font-bold leading-relaxed"
              [class]="actionMessage()!.tipo === 'DESACTIVADO'
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : actionMessage()!.tipo === 'ELIMINADO'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-blue-300 bg-blue-50 text-blue-800'"
            >
              <div class="flex items-start gap-2">
                <span class="text-base leading-none">
                  @if (actionMessage()!.tipo === 'DESACTIVADO') { ⚠️ }
                  @else if (actionMessage()!.tipo === 'ELIMINADO') { ✅ }
                  @else { 🔄 }
                </span>
                <span>{{ actionMessage()!.texto }}</span>
              </div>
            </div>
          }

          @if (isLoading()) {
            <div class="p-8 text-center text-xs font-mono text-slate-500 uppercase">CARGANDO_DEPARTAMENTOS...</div>
          } @else {
            <!-- Header -->
            <div class="grid grid-cols-[auto_1fr_1.2fr_0.7fr_120px] border-b-2 border-slate-200 bg-slate-50 px-4 py-3 text-[10px] font-bold uppercase tracking-widest text-slate-700">
              <div class="w-2 mr-3"></div>
              <div>NOMBRE</div>
              <div>DESCRIPCION</div>
              <div>CREADO POR</div>
              <div class="text-right">ACCIONES</div>
            </div>

            <div class="max-h-[520px] overflow-auto divide-y divide-slate-100">
              @for (dept of departamentos(); track dept.id) {
                <div
                  class="grid grid-cols-[auto_1fr_1.2fr_0.7fr_120px] items-center px-4 py-3 transition-colors"
                  [class]="dept.activo ? 'hover:bg-slate-50' : 'bg-amber-50/60 opacity-75'"
                >
                  <!-- Status dot -->
                  <div class="w-2 mr-3">
                    <span
                      class="inline-block h-2 w-2 border"
                      [class]="dept.activo ? 'bg-emerald-500 border-emerald-600' : 'bg-amber-400 border-amber-500'"
                      [title]="dept.activo ? 'Activo' : 'Desactivado (tiene tareas)'"
                    ></span>
                  </div>

                  <!-- Name -->
                  <div>
                    <div class="font-mono font-black text-sm" [class]="dept.activo ? 'text-slate-900' : 'text-slate-500'">
                      {{ dept.nombre }}
                    </div>
                    @if (!dept.activo) {
                      <div class="text-[9px] font-mono font-bold text-amber-600 uppercase tracking-wider">DESACTIVADO · tiene tareas</div>
                    }
                  </div>

                  <!-- Description -->
                  <div class="text-xs text-slate-500 pr-2 truncate">{{ dept.descripcion || '—' }}</div>

                  <!-- Creator -->
                  <div class="text-[10px] font-mono text-slate-600">{{ dept.creadoPor || 'system' }}</div>

                  <!-- Actions -->
                  <div class="flex justify-end gap-1.5">
                    <button
                      type="button"
                      (click)="iniciarEdicion(dept)"
                      class="border-2 border-slate-900 bg-white px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-900 hover:bg-slate-900 hover:text-white transition-all"
                      [disabled]="!dept.activo"
                    >
                      EDIT
                    </button>
                    
                    @if (dept.activo) {
                      <button
                        type="button"
                        (click)="eliminarDepartamento(dept)"
                        class="border-2 border-red-600 bg-white px-2 py-1 text-[9px] font-black uppercase tracking-wider text-red-600 hover:bg-red-600 hover:text-white transition-all"
                      >
                        DEL
                      </button>
                    } @else {
                      <button
                        type="button"
                        (click)="reactivarDepartamento(dept)"
                        class="border-2 border-emerald-600 bg-white px-2 py-1 text-[9px] font-black uppercase tracking-wider text-emerald-600 hover:bg-emerald-600 hover:text-white transition-all"
                      >
                        ON
                      </button>
                    }
                  </div>
                </div>
              } @empty {
                <div class="p-8 text-center text-xs font-mono text-slate-500 uppercase">NO_DEPTS_FOUND_</div>
              }
            </div>
          }
        </div>
      </div>
    </div>
  `
})
export class AdminDepartamentosComponent implements OnInit {
  private fb = inject(FormBuilder);
  private svc = inject(AdminDepartamentosService);

  departamentos = signal<Departamento[]>([]);
  isLoading = signal(false);
  isSaving = signal(false);
  editingId = signal<string | null>(null);
  mensajeExito = signal<string | null>(null);
  mensajeError = signal<string | null>(null);
  actionMessage = signal<{ tipo: 'DESACTIVADO' | 'ELIMINADO' | 'REACTIVADO' | 'ACTUALIZADO'; texto: string } | null>(null);

  // Counters derived from list
  activos = () => this.departamentos().filter(d => d.activo).length;
  inactivos = () => this.departamentos().filter(d => !d.activo).length;

  form = this.fb.group({
    nombre: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    descripcion: ['', Validators.maxLength(200)]
  });

  ngOnInit() {
    this.cargarDepartamentos();
  }

  cargarDepartamentos() {
    this.isLoading.set(true);
    this.svc.listarDepartamentos().subscribe({
      next: (data) => { this.isLoading.set(false); this.departamentos.set(data); },
      error: () => { this.isLoading.set(false); this.mensajeError.set('No se pudo cargar la lista de departamentos'); }
    });
  }

  iniciarEdicion(dept: Departamento) {
    this.editingId.set(dept.id);
    this.form.patchValue({
      nombre: dept.nombre,
      descripcion: dept.descripcion || ''
    });
    this.limpiarMensajes();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  cancelarEdicion() {
    this.editingId.set(null);
    this.form.reset();
  }

  onSubmit() {
    if (this.form.invalid || this.isSaving()) return;
    this.limpiarMensajes();
    this.isSaving.set(true);

    const nombre = (this.form.controls.nombre.value || '').trim();
    const descripcion = (this.form.controls.descripcion.value || '').trim() || undefined;
    const request = { nombre, descripcion };

    const obs = this.editingId()
      ? this.svc.actualizarDepartamento(this.editingId()!, request)
      : this.svc.crearDepartamento(request);

    obs.subscribe({
      next: (res) => {
        this.isSaving.set(false);
        const msg = this.editingId() ? `"${res.nombre}" actualizado` : `"${res.nombre}" creado`;
        this.actionMessage.set({ tipo: 'ACTUALIZADO', texto: msg });
        this.form.reset();
        this.editingId.set(null);
        this.cargarDepartamentos();
        setTimeout(() => this.actionMessage.set(null), 5000);
      },
      error: (err) => {
        this.isSaving.set(false);
        this.mensajeError.set(this.extraerError(err));
      }
    });
  }

  crearDepartamento() {
    // Replaced by onSubmit
  }

  eliminarDepartamento(dept: Departamento) {
    this.limpiarMensajes();

    const confirmado = window.confirm(
      `¿Eliminar el departamento "${dept.nombre}"?\n\n` +
      `Si tiene tareas asignadas será DESACTIVADO (sus datos se conservan).\n` +
      `Si no tiene tareas será eliminado permanentemente.`
    );
    if (!confirmado) return;

    this.svc.eliminarDepartamento(dept.id).subscribe({
      next: (res) => {
        this.actionMessage.set({
          tipo: res.accion as 'DESACTIVADO' | 'ELIMINADO',
          texto: res.mensaje
        });
        this.cargarDepartamentos();
        setTimeout(() => this.actionMessage.set(null), 8000);
      },
      error: (err) => this.mensajeError.set(this.extraerError(err))
    });
  }

  reactivarDepartamento(dept: Departamento) {
    this.limpiarMensajes();

    this.svc.reactivarDepartamento(dept.id).subscribe({
      next: (updated) => {
        this.actionMessage.set({
          tipo: 'REACTIVADO',
          texto: `El departamento "${updated.nombre}" fue reactivado. Ya aparece en los selectores de nuevas solicitudes.`
        });
        this.cargarDepartamentos();
        setTimeout(() => this.actionMessage.set(null), 6000);
      },
      error: (err) => this.mensajeError.set(this.extraerError(err))
    });
  }

  private limpiarMensajes() {
    this.mensajeExito.set(null);
    this.mensajeError.set(null);
    this.actionMessage.set(null);
  }

  private extraerError(err: unknown): string {
    if (!err || typeof err !== 'object') return 'Error inesperado';
    const e = err as { error?: { mensaje?: string }; message?: string };
    return e.error?.mensaje || e.message || 'Error inesperado';
  }
}
