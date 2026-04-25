import { Component, inject, OnInit, signal, computed } from '@angular/core';
import { form, FormField, submit, required, minLength, maxLength } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { AdminDepartamentosService, Departamento } from '../../admin/admin-departamentos.service';

@Component({
  selector: 'app-admin-departamentos',
  standalone: true,
  imports: [RouterLink, FormField],
  template: `
    <div class="mx-auto flex max-w-5xl flex-col gap-6 pb-10 sm:gap-8 sm:pb-12">

      <!-- Page Header -->
      <div class="flex flex-col gap-3 border-b-2 border-slate-900 pb-4">
        <button class="w-fit text-[11px] font-bold uppercase tracking-wider text-slate-500 transition-colors hover:text-slate-900 sm:text-xs" [routerLink]="['/']">
          ← BACK_TO_SYS
        </button>
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex items-center gap-3">
            <div class="h-3.5 w-3.5 border-2 border-slate-900 bg-blue-500 sm:h-4 sm:w-4"></div>
            <h2 class="text-lg font-black uppercase tracking-[0.14em] text-slate-900 sm:text-2xl sm:tracking-widest">DEPT_ADMIN_PANEL_</h2>
          </div>
          <div class="flex flex-wrap items-center gap-2 sm:gap-3">
            <span class="border border-emerald-400 bg-emerald-50 px-2.5 py-1 text-[11px] font-mono text-emerald-700 sm:px-3 sm:text-[12px]">
              ACTIVOS: {{ activos() }}
            </span>
            <span class="border border-amber-400 bg-amber-50 px-2.5 py-1 text-[11px] font-mono text-amber-700 sm:px-3 sm:text-[12px]">
              INACTIVOS: {{ inactivos() }}
            </span>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(300px,340px)_1fr] lg:gap-8">

        <!-- Create/Edit Form -->
        <div class="h-fit border-2 border-slate-900 bg-white p-4 shadow-[6px_6px_0_0_var(--theme-border-text-color)] sm:p-6 sm:shadow-[8px_8px_0_0_var(--theme-border-text-color)]">
          <h3 class="text-xs font-black uppercase tracking-widest text-slate-900 border-b-2 border-slate-100 pb-2 mb-4">
            {{ editingId() ? 'EDIT_DEPT_' : 'CREATE_DEPT_' }}
          </h3>

          <form (submit)="onSubmit(); $event.preventDefault()" class="flex flex-col gap-4">
            <div class="flex flex-col gap-2">
              <label class="text-[12px] font-bold text-slate-700 uppercase tracking-widest">NOMBRE_</label>
              <input
                type="text"
                [formField]="deptForm.nombre"
                class="border-2 border-slate-900 bg-slate-50 px-3 py-2 text-[12px] font-mono text-slate-900 transition-all focus:border-blue-600 focus:bg-white focus:outline-none"
                placeholder="Ej: Recursos Humanos"
              />
              @if (deptForm.nombre().invalid() && deptForm.nombre().touched()) {
                <span class="text-[13px] text-red-600 font-mono">Nombre requerido (mín. 2 chars)</span>
              }
            </div>

            <div class="flex flex-col gap-2">
              <label class="text-[12px] font-bold text-slate-700 uppercase tracking-widest">
                DESCRIPCION_ <span class="text-slate-400 font-normal normal-case">(opcional)</span>
              </label>
              <textarea
                [formField]="deptForm.descripcion"
                rows="3"
                class="resize-none border-2 border-slate-900 bg-slate-50 px-3 py-2 text-[12px] font-mono text-slate-900 transition-all focus:border-blue-600 focus:bg-white focus:outline-none"
                placeholder="Descripcion del departamento..."
              ></textarea>
            </div>

            @if (mensajeError()) {
              <div class="border-l-4 border-red-500 bg-red-50 px-3 py-2 text-[12px] font-mono font-bold text-red-700">
                {{ mensajeError() }}
              </div>
            }
            @if (mensajeExito()) {
              <div class="border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2 text-[12px] font-mono font-bold text-emerald-700">
                {{ mensajeExito() }}
              </div>
            }

            <div class="flex flex-col gap-2 sm:flex-row">
              <button
                type="submit"
                [disabled]="deptForm().invalid() || isSaving()"
                class="flex-1 border-2 border-slate-900 bg-slate-900 px-4 py-2.5 text-[12px] font-black uppercase tracking-widest text-white transition-all hover:bg-md-blue hover:border-md-blue disabled:opacity-50 flex items-center justify-center gap-2"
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
                  class="border-2 border-slate-300 bg-white px-3 py-2.5 text-[12px] font-black uppercase tracking-widest text-slate-500 hover:bg-slate-50 transition-all"
                >
                  X
                </button>
              }
            </div>
          </form>

          <!-- Info box -->
          <div class="mt-6 border border-amber-300 bg-amber-50 p-3">
            <p class="text-[12px] font-mono leading-relaxed text-amber-800 sm:text-[13px]">
              <span class="font-black">SMART DELETE:</span> Si un departamento tiene tareas en el sistema, se
              <span class="font-black">desactiva</span> (ya no aparece en nuevas solicitudes pero sus datos se conservan).
              Si no tiene tareas, se elimina permanentemente.
            </p>
          </div>
        </div>

        <!-- Departments Table -->
        <div class="overflow-hidden border-2 border-slate-900 bg-white shadow-[6px_6px_0_0_var(--theme-border-text-color)] sm:shadow-[8px_8px_0_0_var(--theme-border-text-color)]">
          <div class="flex items-center justify-between border-b-2 border-slate-900 bg-slate-900 px-3 py-2.5 sm:px-4 sm:py-3">
            <span class="text-[11px] font-bold uppercase tracking-widest text-white sm:text-[12px]">DEPTS_REGISTRY_</span>
            <span class="hidden text-[13px] font-mono text-slate-400 sm:inline">SOLO ADMIN PUEDE GESTIONAR</span>
          </div>

          <!-- Action feedback banner -->
          @if (actionMessage()) {
            <div
              class="border-b-2 px-3 py-3 text-[11px] font-mono font-bold leading-relaxed sm:px-4 sm:text-[12px]"
              [class]="actionMessage()!.tipo === 'DESACTIVADO'
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : actionMessage()!.tipo === 'ELIMINADO'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-blue-300 bg-blue-50 text-blue-800'"
            >
              <div class="flex items-start gap-2 sm:gap-3">
                <span class="inline-flex border px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider"
                  [class]="actionMessage()!.tipo === 'DESACTIVADO'
                    ? 'border-amber-500 bg-amber-100 text-amber-800'
                    : actionMessage()!.tipo === 'ELIMINADO'
                      ? 'border-emerald-500 bg-emerald-100 text-emerald-800'
                      : 'border-blue-500 bg-blue-100 text-blue-800'"
                >
                  {{ actionMessage()!.tipo }}
                </span>
                <span>{{ actionMessage()!.texto }}</span>
              </div>
            </div>
          }

          @if (isLoading()) {
            <div class="p-8 text-center text-xs font-mono text-slate-500 uppercase">CARGANDO_DEPARTAMENTOS...</div>
          } @else {
            <!-- Header -->
            <div class="hidden lg:grid grid-cols-[auto_1fr_1.2fr_0.7fr_120px] border-b-2 border-slate-200 bg-slate-50 px-4 py-3 text-[12px] font-bold uppercase tracking-widest text-slate-700">
              <div class="w-2 mr-3"></div>
              <div>NOMBRE</div>
              <div>DESCRIPCION</div>
              <div>CREADO POR</div>
              <div class="text-right">ACCIONES</div>
            </div>

            <div class="max-h-[70vh] divide-y divide-slate-100 overflow-auto">
              @for (dept of departamentos(); track dept.id) {
                <div
                  class="flex flex-col gap-2 px-3 py-3 transition-colors sm:px-4 sm:py-3 sm:gap-3 lg:grid lg:grid-cols-[auto_1fr_1.2fr_0.7fr_120px] lg:items-center lg:gap-0"
                  [class]="dept.activo ? 'hover:bg-slate-50' : 'bg-amber-50/60 opacity-75'"
                >
                  <!-- Status dot -->
                  <div class="mr-3 flex w-auto items-center gap-2 lg:w-2 lg:block">
                    <span
                      class="inline-block h-2 w-2 border"
                      [class]="dept.activo ? 'bg-emerald-500 border-emerald-600' : 'bg-amber-400 border-amber-500'"
                      [title]="dept.activo ? 'Activo' : 'Desactivado (tiene tareas)'"
                    ></span>
                    <span class="text-[10px] font-black uppercase tracking-wider text-slate-400 lg:hidden">
                      {{ dept.activo ? 'ACTIVO' : 'DESACTIVADO' }}
                    </span>
                  </div>

                  <!-- Name -->
                  <div>
                    <div class="font-mono font-black text-sm" [class]="dept.activo ? 'text-slate-900' : 'text-slate-500'">
                      <span class="mr-1 text-[10px] font-black tracking-wider text-slate-400 lg:hidden">NOMBRE:</span>
                      {{ dept.nombre }}
                    </div>
                    @if (!dept.activo) {
                      <div class="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-600 sm:text-[13px]">DESACTIVADO · tiene tareas</div>
                    }
                  </div>

                  <!-- Description -->
                  <div class="pr-2 text-[12px] text-slate-500 lg:truncate">
                    <span class="mr-1 text-[10px] font-black tracking-wider text-slate-400 lg:hidden">DESCRIPCION:</span>
                    {{ dept.descripcion || '—' }}
                  </div>

                  <!-- Creator -->
                  <div class="text-[12px] font-mono text-slate-600">
                    <span class="mr-1 text-[10px] font-black tracking-wider text-slate-400 lg:hidden">CREADO POR:</span>
                    {{ dept.creadoPor || 'system' }}
                  </div>

                  <!-- Actions -->
                  <div class="flex gap-1.5 pt-1 lg:justify-end lg:pt-0">
                    <button
                      type="button"
                      (click)="iniciarEdicion(dept)"
                      class="border-2 border-slate-900 bg-white px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-900 transition-all hover:bg-slate-900 hover:text-white sm:text-[12px]"
                      [disabled]="!dept.activo"
                    >
                      EDIT
                    </button>
                    
                    @if (dept.activo) {
                      <button
                        type="button"
                        (click)="eliminarDepartamento(dept)"
                        class="border-2 border-red-600 bg-white px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-red-600 transition-all hover:bg-red-600 hover:text-white sm:text-[12px]"
                      >
                        DEL
                      </button>
                    } @else {
                      <button
                        type="button"
                        (click)="reactivarDepartamento(dept)"
                        class="border-2 border-emerald-600 bg-white px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-emerald-600 transition-all hover:bg-emerald-600 hover:text-white sm:text-[12px]"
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
  private svc = inject(AdminDepartamentosService);

  departamentos = signal<Departamento[]>([]);
  isLoading = signal(false);
  isSaving = signal(false);
  editingId = signal<string | null>(null);
  mensajeExito = signal<string | null>(null);
  mensajeError = signal<string | null>(null);
  actionMessage = signal<{ tipo: 'DESACTIVADO' | 'ELIMINADO' | 'REACTIVADO' | 'ACTUALIZADO'; texto: string } | null>(null);

  // Counters derived from list (cached with computed)
  activos = computed(() => this.departamentos().filter(d => d.activo).length);
  inactivos = computed(() => this.departamentos().filter(d => !d.activo).length);

  deptModel = signal({
    nombre: '',
    descripcion: ''
  });

  deptForm = form(this.deptModel, (s) => {
    required(s.nombre);
    minLength(s.nombre, 2);
    maxLength(s.nombre, 60);
    maxLength(s.descripcion, 200);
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
    this.deptModel.set({
      nombre: dept.nombre,
      descripcion: dept.descripcion || ''
    });
    this.limpiarMensajes();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  cancelarEdicion() {
    this.editingId.set(null);
    this.deptModel.set({ nombre: '', descripcion: '' });
    this.deptForm().reset();
  }

  onSubmit() {
    submit(this.deptForm, async () => {
      this.limpiarMensajes();
      this.isSaving.set(true);

      const nombre = (this.deptModel().nombre || '').trim();
      const descripcion = (this.deptModel().descripcion || '').trim() || undefined;
      const request = { nombre, descripcion };

    const obs = this.editingId()
      ? this.svc.actualizarDepartamento(this.editingId()!, request)
      : this.svc.crearDepartamento(request);

    obs.subscribe({
      next: (res) => {
        this.isSaving.set(false);
        const msg = this.editingId() ? `"${res.nombre}" actualizado` : `"${res.nombre}" creado`;
        this.actionMessage.set({ tipo: 'ACTUALIZADO', texto: msg });
        this.deptModel.set({ nombre: '', descripcion: '' });
        this.deptForm().reset();
        this.editingId.set(null);
        this.cargarDepartamentos();
        setTimeout(() => this.actionMessage.set(null), 5000);
      },
      error: (err) => {
        this.isSaving.set(false);
        this.mensajeError.set(this.extraerError(err));
      }
    });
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
