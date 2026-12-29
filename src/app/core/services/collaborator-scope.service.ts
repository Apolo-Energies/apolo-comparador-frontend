import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpBackend, HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { MessageService } from 'primeng/api';
import { Observable, catchError, forkJoin, from, map, of, switchMap, throwError } from 'rxjs';
import { UserService } from './user.service';
import { ViewAsService } from './view-as.service';
import { environment } from '../../../environments/environment';
import type { UserPaged } from '../models/user.model';
import type { BrandSummary, BrandUser } from '../models/brand.model';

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
  private readonly http        = inject(HttpClient);
  private readonly rawHttp     = new HttpClient(inject(HttpBackend));

  readonly options    = signal<CollaboratorOption[]>([]);
  readonly loading    = signal(false);
  /** La última carga de la lista de colaboradores falló (el diálogo lo dice y ofrece reintentar). */
  readonly loadError  = signal(false);
  readonly selected   = signal<CollaboratorOption | null>(null);
  readonly dialogOpen = signal(false);
  private  loaded     = false;

  /** Qué lista enseña la ventana: colaboradores o marcas blancas (desde el recuadro «Ver como»). */
  readonly mode         = signal<'colaborador' | 'marca'>('colaborador');
  /** Una opción por marca con administrador: elegirla abre la vista con la cuenta de ese administrador. */
  readonly brandOptions = signal<CollaboratorOption[]>([]);
  readonly brandLoading = signal(false);
  readonly brandError   = signal(false);
  private  brandsLoaded = false;

  /** Colaborador que se está viendo (null = cuenta del Master, todos). */
  readonly current = computed<CollaboratorOption | null>(() => {
    const t = this.viewAs.target();
    if (!t) return null;
    return this.options().find(o => o.id === t.id) ?? { id: t.id, name: t.name, email: t.email };
  });

  openDialog(mode: 'colaborador' | 'marca' = 'colaborador'): void {
    this.mode.set(mode);
    if (mode === 'marca') this.loadBrands(); else this.loadOptions();
    this.dialogOpen.set(true);
  }

  /** Botón «Reintentar» del diálogo: vuelve a pedir la lista del modo abierto. */
  retry(): void {
    if (this.mode() === 'marca') this.loadBrands(); else this.loadOptions();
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
    this.loadError.set(false);
    this.fetchUsers().subscribe({
      next: res => {
        this.options.set(res.items.map(u => ({ id: u.id, name: u.fullName, email: u.email, parent: u.parentFullName })));
        this.loading.set(false);
        this.loaded = true;
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      },
    });
  }

  /** Marcas blancas (GET /brand) con su administrador (GET /brand/{id}/user); las que no tienen administrador no se pueden ver y no salen. */
  private loadBrands(): void {
    if (this.brandsLoaded || this.brandLoading()) return;
    this.brandLoading.set(true);
    this.brandError.set(false);
    const base = `${environment.apiUrl}/brand`;
    this.asMaster<BrandSummary[]>(base).pipe(
      switchMap(brands => brands.length ? forkJoin(brands.map(b =>
        this.asMaster<BrandUser>(`${base}/${b.id}/user`).pipe(
          map(u => ({ b, u })),
        ))) : of([])),
    ).subscribe({
      next: rows => {
        this.brandOptions.set(rows
          .filter(r => !!r.u?.id)
          .sort((a, z) => a.b.name.localeCompare(z.b.name, 'es'))
          .map(({ b, u }) => ({ id: u.id, name: b.name, email: u.email, parent: u.fullName })));
        this.brandLoading.set(false);
        this.brandsLoaded = true;
      },
      error: () => {
        this.brandLoading.set(false);
        this.brandError.set(true);
      },
    });
  }

  /** GET con el token del Master aunque haya una vista abierta; un 404 (marca sin administrador) se toma como null. */
  private asMaster<T>(url: string): Observable<T> {
    const req = (headers?: HttpHeaders) => this.rawHttp.get<T>(url, { headers }).pipe(
      catchError(err => err?.status === 404 ? of(null as T) : throwError(() => err)),
    );
    if (!this.viewAs.active()) return this.http.get<T>(url).pipe(catchError(err => err?.status === 404 ? of(null as T) : throwError(() => err)));
    return from(this.viewAs.freshMasterToken()).pipe(switchMap(master => req(new HttpHeaders({ Authorization: `Bearer ${master}` }))));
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
