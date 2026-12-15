import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpBackend, HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { MessageService } from 'primeng/api';
import { from, switchMap } from 'rxjs';
import { UserService } from './user.service';
import { ViewAsService } from './view-as.service';
import { environment } from '../../../environments/environment';
import type { UserPaged } from '../models/user.model';

export interface CollaboratorOption {
  id:     string;
  name:   string;
  /** Distingue a colaboradores con el mismo nombre (hay cuentas duplicadas). */
  email?: string;
  /** Colaborador del que depende (empresa o red), p. ej. para saber cuál es la cuenta de Vanty. */
  parent?: string | null;
}

/**
 * Selector "Ver como colaborador" del Master (botón de la cabecera y el ítem del sidebar
 * "APOLO ENERGIES → Colaborador", ver openCollaboratorDialogGuard).
 *
 * Elegir un colaborador abre una vista con su identidad en la misma pestaña (ViewAsService):
 * todo el portal, y cualquier módulo futuro, muestra solo sus datos. "Todos los colaboradores"
 * sale de la vista y vuelve a la cuenta del Master.
 *
 * `selected` queda de los filtros por pantalla anteriores (targetUserId). Con la vista ya no se
 * rellena: las pantallas lo siguen leyendo, pero el filtro lo hace el token.
 */
@Injectable({ providedIn: 'root' })
export class CollaboratorScopeService {
  private readonly userService = inject(UserService);
  private readonly viewAs      = inject(ViewAsService);
  private readonly messages    = inject(MessageService);
  private readonly rawHttp     = new HttpClient(inject(HttpBackend));

  readonly options    = signal<CollaboratorOption[]>([]);
  readonly loading    = signal(false);
  readonly selected   = signal<CollaboratorOption | null>(null);
  readonly dialogOpen = signal(false);
  private  loaded     = false;

  /** Colaborador que se está viendo (null = cuenta del Master, todos). */
  readonly current = computed<CollaboratorOption | null>(() => {
    const t = this.viewAs.target();
    if (!t) return null;
    return this.options().find(o => o.id === t.id) ?? { id: t.id, name: t.name, email: t.email };
  });

  openDialog(): void {
    this.loadOptions();
    this.dialogOpen.set(true);
  }

  closeDialog(): void {
    this.dialogOpen.set(false);
  }

  select(option: CollaboratorOption | null): void {
    if (option?.id === this.current()?.id) {
      this.dialogOpen.set(false);
      return;
    }
    if (!option) {
      this.dialogOpen.set(false);
      void this.viewAs.exit();
      return;
    }
    // El diálogo sigue abierto (con el botón ocupado) hasta que la app recarga como ese colaborador.
    this.viewAs.enter(option.id).catch((err: { status?: number; error?: { error?: string } }) => {
      // Un aviso a la vez: reintentos seguidos no apilan avisos iguales.
      this.messages.clear('view-as');
      this.messages.add({
        key: 'view-as',
        severity: 'error',
        summary: `No se pudo abrir la vista de ${option.name}`,
        detail: viewAsErrorText(err),
        life: 6000,
      });
    });
  }

  private loadOptions(): void {
    if (this.loaded || this.loading()) return;
    this.loading.set(true);
    this.fetchUsers().subscribe({
      next: res => {
        this.options.set(res.items.map(u => ({ id: u.id, name: u.fullName, email: u.email, parent: u.parentFullName })));
        this.loading.set(false);
        this.loaded = true;
      },
      error: () => {
        this.loading.set(false);
        this.messages.add({ key: 'view-as', severity: 'error', summary: 'No se pudo cargar la lista de colaboradores', detail: 'Inténtalo de nuevo en unos segundos.', life: 5000 });
      },
    });
  }

  /** Dentro de una vista el token es del colaborador: la lista se pide con el del Master. */
  private fetchUsers() {
    if (!this.viewAs.active()) return this.userService.getByFilters({ pageSize: 200 });
    return from(this.viewAs.freshMasterToken()).pipe(
      switchMap(master => this.rawHttp.get<UserPaged>(`${environment.apiUrl}/user/user-filter`, {
        params:  new HttpParams().set('page', '1').set('pageSize', '200'),
        headers: new HttpHeaders({ Authorization: `Bearer ${master}` }),
      })),
    );
  }
}

/** Mensaje claro según la causa (el backend manda el motivo en `error` para 400/403/404 de negocio). */
function viewAsErrorText(err: { status?: number; error?: { error?: string } }): string {
  if (err?.error?.error) return err.error.error;
  if (err?.status === 0) return 'No hay conexión con el servidor. Revisa tu conexión e inténtalo de nuevo.';
  if (err?.status === 404) return 'El servidor todavía no tiene esta función. Hace falta desplegar el backend.';
  if (err?.status === 401) return 'Tu sesión ha caducado. Vuelve a entrar.';
  return 'Ha fallado el servidor. Inténtalo de nuevo en unos segundos.';
}
