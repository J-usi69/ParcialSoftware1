import { Component, inject, OnInit, signal, computed, effect } from '@angular/core';
import { form, FormField, submit, required, minLength, disabled, readonly } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import {
  AdminUser,
  AdminUsersService,
  RolUsuario
} from '../../admin/admin-users.service';
import { WorkflowSupportService } from '../../workflow/workflow-support.service';
import { BASE_PATH } from '../../api/variables';
import { AuthService } from '../../auth/auth.service';


@Component({
  selector: 'app-admin-usuarios',
  standalone: true,
  imports: [RouterLink, FormField],
  templateUrl: './admin-usuarios.component.html'
})
export class AdminUsuariosComponent implements OnInit {
  private adminUsersService = inject(AdminUsersService);
  private workflowSupportService = inject(WorkflowSupportService);
  private authService = inject(AuthService);
  public basePath = inject(BASE_PATH);


  readonly roles: RolUsuario[] = ['SOLICITANTE', 'REVISOR', 'ADMINISTRADOR'];
  private readonly fallbackDepartamentos = ['Sistemas', 'Ventas', 'Recursos Humanos'];

  usuarios = signal<AdminUser[]>([]);
  departamentosCatalogo = signal<string[]>(this.fallbackDepartamentos);
  isLoading = signal(false);
  isSaving = signal(false);
  mensajeExito = signal<string | null>(null);
  mensajeError = signal<string | null>(null);
  editingUserId = signal<string | null>(null);

  enModoEdicion = computed(() => this.editingUserId() !== null);

  userModel = signal({
    username: '',
    password: '',
    nombreCompleto: '',
    rol: 'SOLICITANTE' as RolUsuario,
    departamento: 'Sistemas'
  });

  userForm = form(this.userModel, (s) => {
    readonly(s.username, () => this.enModoEdicion());
    required(s.username);

    if (!this.enModoEdicion()) {
      required(s.password);
    }
    required(s.nombreCompleto);
    minLength(s.nombreCompleto, 3);
    required(s.rol);
    if (this.userModel().rol !== 'ADMINISTRADOR') {
      required(s.departamento);
    }
    disabled(s.departamento, () => this.userModel().rol === 'ADMINISTRADOR');
  });

  constructor() {
    effect(() => {
      const rol = this.userModel().rol;
      const catalogo = this.departamentosCatalogo();
      
      if (rol === 'ADMINISTRADOR') {
        if (this.userModel().departamento !== '') {
          this.userModel.update(m => ({ ...m, departamento: '' }));
        }
      } else {
        const actual = (this.userModel().departamento || '').trim();
        if (!actual || !catalogo.includes(actual)) {
          this.userModel.update(m => ({ ...m, departamento: catalogo[0] || 'Sistemas' }));
        }
      }
    }, { allowSignalWrites: true });
  }

  ngOnInit() {
    this.cargarCatalogoDepartamentos();
    this.cargarUsuarios();
  }



  cargarUsuarios() {
    this.isLoading.set(true);
    this.mensajeError.set(null);

    this.adminUsersService.listarUsuarios().subscribe({
      next: (usuarios) => {
        this.isLoading.set(false);
        this.usuarios.set(usuarios);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.mensajeError.set(this.extraerMensajeError(err, 'No se pudo cargar la lista de usuarios'));
      }
    });
  }

  iniciarEdicion(usuario: AdminUser) {
    this.mensajeError.set(null);
    this.mensajeExito.set(null);
    this.editingUserId.set(usuario.id);

    this.userModel.set({
      username: usuario.username,
      password: '',
      nombreCompleto: usuario.nombreCompleto,
      rol: usuario.rol,
      departamento: usuario.departamento || ''
    });
  }

  cancelarEdicion() {
    this.editingUserId.set(null);
    this.reiniciarFormulario();
    this.mensajeError.set(null);
  }

  guardarUsuario() {
    submit(this.userForm, async () => {
      this.mensajeError.set(null);
      this.mensajeExito.set(null);

      const rol = this.userModel().rol;
      const nombreCompleto = (this.userModel().nombreCompleto || '').trim();
      const password = (this.userModel().password || '').trim();
      const departamento = (this.userModel().departamento || '').trim();

    this.isSaving.set(true);

    if (this.enModoEdicion()) {
      const id = this.editingUserId();
      if (!id) {
        this.isSaving.set(false);
        return;
      }

      this.adminUsersService
        .actualizarUsuario(id, {
          nombreCompleto,
          rol,
          departamento: rol === 'ADMINISTRADOR' ? undefined : departamento,
          password: password || undefined
        })
        .subscribe({
          next: () => {
            this.isSaving.set(false);
            this.mensajeExito.set('Usuario actualizado exitosamente');
            this.cargarUsuarios();
            this.cancelarEdicion();
          },
          error: (err) => {
            this.isSaving.set(false);
            this.mensajeError.set(this.extraerMensajeError(err, 'No se pudo actualizar el usuario'));
          }
        });

      return;
    }

      const username = (this.userModel().username || '').trim();

      this.adminUsersService
        .crearUsuario({
          username,
          password,
          nombreCompleto,
          rol,
          departamento: rol === 'ADMINISTRADOR' ? undefined : departamento
        })
        .subscribe({
          next: () => {
            this.isSaving.set(false);
            this.mensajeExito.set('Usuario creado exitosamente');
            this.cargarUsuarios();
            this.reiniciarFormulario();
          },
          error: (err) => {
            this.isSaving.set(false);
            this.mensajeError.set(this.extraerMensajeError(err, 'No se pudo crear el usuario'));
          }
        });
    });
  }

  eliminarUsuario(usuario: AdminUser) {
    this.mensajeError.set(null);
    this.mensajeExito.set(null);

    if (!usuario.id) {
      this.mensajeError.set('El usuario no tiene un ID válido para eliminar');
      return;
    }

    const confirmado = window.confirm(`Eliminar al usuario ${usuario.username}?`);
    if (!confirmado) {
      return;
    }

    this.adminUsersService.eliminarUsuario(usuario.id).subscribe({
      next: () => {
        this.mensajeExito.set(`Usuario ${usuario.username} eliminado`);
        if (this.editingUserId() === usuario.id) {
          this.cancelarEdicion();
        }
        this.cargarUsuarios();
      },
      error: (err) => {
        this.mensajeError.set(this.extraerMensajeError(err, 'No se pudo eliminar el usuario'));
      }
    });
  }

  onFileSelected(event: any) {
    const file: File = event.target.files[0];
    const id = this.editingUserId();

    if (file && id) {
      this.isSaving.set(true);
      this.adminUsersService.subirAvatar(id, file).subscribe({
        next: (user) => {
          this.isSaving.set(false);
          this.mensajeExito.set('Foto de perfil actualizada');
          // Update list
          this.usuarios.update(list => list.map(u => u.id === id ? user : u));
          // If admin is editing their own account, refresh the navbar avatar
          const currentUsername = this.authService.currentUser()?.username;
          if (user.username === currentUsername) {
            this.authService.updateCurrentUser({
              avatarUrl: user.avatarUrl
                ? (user.avatarUrl.startsWith('http') ? user.avatarUrl : this.basePath + user.avatarUrl)
                : undefined
            });
          }
        },
        error: (err) => {
          this.isSaving.set(false);
          this.mensajeError.set(this.extraerMensajeError(err, 'No se pudo subir la foto'));
        }
      });
    }
  }


  private cargarCatalogoDepartamentos() {
    this.workflowSupportService.obtenerCatalogoDepartamentos().subscribe({
      next: (catalogo) => {
        if (catalogo.length > 0) {
          this.departamentosCatalogo.set(catalogo);
        }
      },
      error: () => {
        this.departamentosCatalogo.set(this.fallbackDepartamentos);
      }
    });
  }

  private reiniciarFormulario() {
    this.userModel.set({
      username: '',
      password: '',
      nombreCompleto: '',
      rol: 'SOLICITANTE',
      departamento: this.departamentosCatalogo()[0] || 'Sistemas'
    });
    this.userForm().reset();
  }

  private extraerMensajeError(err: unknown, fallback: string): string {
    if (!err || typeof err !== 'object') {
      return fallback;
    }

    const apiError = err as { error?: { mensaje?: string } };
    return apiError.error?.mensaje || fallback;
  }
}