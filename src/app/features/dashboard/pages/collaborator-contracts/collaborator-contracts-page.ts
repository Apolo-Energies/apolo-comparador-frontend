import {
  ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal,
} from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { HttpResponse } from '@angular/common/http';
import { Observable, catchError, of, switchMap, tap } from 'rxjs';
import { AlertComponent, AlertService, DialogComponent } from '@apolo-energies/ui';
import { PaginatorComponent } from '@apolo-energies/table';
import { PageHeaderComponent } from '../../../../shared/ui/page-header/page-header';
import { StatCardComponent, StatState } from '../../../../shared/ui/stat-card/stat-card';
import { TabsComponent, TabOption } from '../../../../shared/ui/tabs/tabs';
import { TableSkeletonComponent } from '../../../../shared/components/table-skeleton/table-skeleton.component';
import { CollaboratorContractsService } from '../../../../core/services/collaborator-contracts.service';
import {
  CollaboratorContractQuery, CollaboratorContractRow, CollaboratorContractStatusFilter,
  CollaboratorContractSummary, CollaboratorPersonType,
} from '../../../../core/models/collaborator-contract.model';
import { saveBlobResponse } from '../../../../core/helpers/download.utils';
import {
  STATUS_FILTERS, canSendLink, distinctVersions, expiresSoon, isOutdated, matchesSearch, matchesStatus,
  matchesVersion, providerLabel, statusMeta,
} from './collaborator-contracts.helpers';
import { TermsNotificationsPanel } from './terms-notifications-panel/terms-notifications-panel';
import { InvitationsPanel } from './invitations-panel/invitations-panel';
import { InviteCollaboratorDialog } from './invite-collaborator-dialog/invite-collaborator-dialog';

type Tab = 'contracts' | 'invitations' | 'notifications';

/** Valores del filtro de versión que no son una versión exacta. */
const VERSION_GROUPS = ['current', 'outdated', 'none'];

/** Máximo de contratos que incluye el ZIP (lo limita el backend). */
const ZIP_CAP = 500;

@Component({
  selector: 'app-collaborator-contracts-page',
  standalone: true,
  imports: [
    DatePipe, RouterLink, AlertComponent, DialogComponent, PaginatorComponent,
    PageHeaderComponent, StatCardComponent, TabsComponent, TableSkeletonComponent, TermsNotificationsPanel,
    InvitationsPanel, InviteCollaboratorDialog,
  ],
  templateUrl: './collaborator-contracts-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollaboratorContractsPage {
  private readonly api = inject(CollaboratorContractsService);
  private readonly alert = inject(AlertService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly tabs: TabOption[] = [
    { value: 'contracts',     label: 'Contratos' },
    { value: 'invitations',   label: 'Invitaciones' },
    { value: 'notifications', label: 'Avisos de cambios' },
  ];
  protected readonly tab = signal<Tab>('contracts');
  /** Los paneles de invitaciones y de avisos se crean la primera vez que se abre su pestaña. */
  protected readonly notificationsOpened = signal(false);
  protected readonly invitationsOpened = signal(false);
  protected readonly inviteOpen = signal(false);
  /** Se incrementa al enviar una invitación para que el panel recargue su listado. */
  protected readonly invitationsReload = signal(0);

  protected readonly statusFilters = STATUS_FILTERS;
  protected readonly status = signal<CollaboratorContractStatusFilter>('All');
  protected readonly personType = signal<CollaboratorPersonType | ''>('');
  protected readonly version = signal('');
  protected readonly searchInput = signal('');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(25);

  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  /**
   * Todos los colaboradores, cargados de una vez (no llegan a mil): los filtros, el buscador y la
   * paginación trabajan en memoria y no hacen peticiones.
   */
  protected readonly all = signal<CollaboratorContractRow[] | null>(null);
  /** El backend tiene más de los que se pudieron traer de una vez. */
  protected readonly truncated = signal(false);

  /** Filtros de tipo, búsqueda y versión (los que también acotan las tarjetas de resumen). */
  private readonly scoped = computed(() => {
    const type = this.personType();
    const term = this.searchInput();
    const v = this.version();
    return (this.all() ?? []).filter(r =>
      (!type || r.personType === type) && matchesSearch(r, term) && matchesVersion(r, v));
  });
  /** Lo que se ve en la tabla: lo anterior más el filtro de estado. */
  private readonly filtered = computed(() => {
    const s = this.status();
    return this.scoped().filter(r => matchesStatus(r, s));
  });
  protected readonly totalCount = computed(() => this.filtered().length);
  protected readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalCount() / this.pageSize())));
  protected readonly rows = computed(() => {
    const size = this.pageSize();
    const start = (Math.min(this.page(), this.totalPages()) - 1) * size;
    return this.filtered().slice(start, start + size);
  });
  protected readonly summary = computed<CollaboratorContractSummary | null>(() => {
    if (!this.all()) return null;
    const rows = this.scoped();
    return {
      total:            rows.length,
      signed:           rows.filter(r => matchesStatus(r, 'Signed')).length,
      pendingSignature: rows.filter(r => matchesStatus(r, 'PendingSignature')).length,
      noContract:       rows.filter(r => r.status === 'NoContract').length,
      expired:          rows.filter(r => r.status === 'Expired').length,
    };
  });
  /** Versiones exactas del desplegable (con los filtros de tipo y búsqueda, sin el de versión). */
  protected readonly versionOptions = computed(() => {
    const type = this.personType();
    const term = this.searchInput();
    const list = distinctVersions((this.all() ?? []).filter(r => (!type || r.personType === type) && matchesSearch(r, term)));
    const v = this.version();
    return v && !VERSION_GROUPS.includes(v) && !list.includes(v) ? [v, ...list] : list;
  });
  protected readonly cardState = computed<StatState>(() =>
    this.summary() ? 'ok' : this.error() ? 'error' : 'loading');
  protected readonly zipCap = ZIP_CAP;

  /** Descarga en curso por fila: `${contractId}:signed|evidence`. */
  protected readonly busy = signal<string | null>(null);
  protected readonly zipping = signal(false);

  protected readonly confirmRow = signal<CollaboratorContractRow | null>(null);
  protected readonly sendingLink = signal(false);

  /** Filtro actual, para el ZIP (lo genera el backend con los mismos criterios). */
  private readonly query = computed<CollaboratorContractQuery>(() => ({
    status: this.status(), personType: this.personType(), version: this.version(), search: this.searchInput().trim(),
  }));
  private readonly reload$ = signal(0);

  protected readonly statusMeta = statusMeta;
  protected readonly providerLabel = providerLabel;
  protected readonly isOutdated = isOutdated;
  protected readonly canSendLink = canSendLink;
  protected readonly expiresSoon = expiresSoon;

  constructor() {
    if (!this.isBrowser) return;

    toObservable(this.reload$).pipe(
      tap(() => { this.loading.set(true); this.error.set(false); }),
      switchMap(() => this.api.listAll().pipe(catchError(() => of(null)))),
      takeUntilDestroyed(),
    ).subscribe(res => {
      this.loading.set(false);
      if (!res) { this.error.set(true); return; }
      this.all.set(res.items);
      this.truncated.set(res.totalCount > res.items.length);
    });
  }

  // ── Filtros ───────────────────────────────────────────────────────────────

  protected onTab(value: string): void {
    this.tab.set(value as Tab);
    if (value === 'notifications') this.notificationsOpened.set(true);
    if (value === 'invitations') this.invitationsOpened.set(true);
  }

  // ── Invitaciones ──────────────────────────────────────────────────────────

  protected onInviteClosed(sent: boolean): void {
    this.inviteOpen.set(false);
    if (!sent) return;
    this.invitationsReload.update(n => n + 1);
    this.onTab('invitations');
  }

  /** "Ver contrato" de una invitación completada: pestaña Contratos filtrada por su email. */
  protected showContractsFor(email: string): void {
    this.searchInput.set(email);
    this.status.set('All');
    this.personType.set('');
    this.version.set('');
    this.page.set(1);
    this.tab.set('contracts');
  }

  protected setStatus(s: CollaboratorContractStatusFilter): void {
    this.status.set(s);
    this.page.set(1);
  }

  protected onPersonType(ev: Event): void {
    this.personType.set((ev.target as HTMLSelectElement).value as CollaboratorPersonType | '');
    this.page.set(1);
  }

  protected onVersion(ev: Event): void {
    this.version.set((ev.target as HTMLSelectElement).value);
    this.page.set(1);
  }

  /** Filtra al momento, en memoria: escribir no hace peticiones. */
  protected onSearch(ev: Event): void {
    this.searchInput.set((ev.target as HTMLInputElement).value);
    this.page.set(1);
  }

  protected clearSearch(): void {
    this.searchInput.set('');
    this.page.set(1);
  }

  protected onPageSize(size: number): void {
    this.pageSize.set(size);
    this.page.set(1);
  }

  protected reload(): void {
    this.reload$.update(n => n + 1);
  }

  // ── Descargas ─────────────────────────────────────────────────────────────

  protected downloadSigned(row: CollaboratorContractRow): void {
    if (!row.contractId) return;
    this.download(`${row.contractId}:signed`, this.api.downloadSigned(row.contractId), `${this.fileBase(row)}-contrato-firmado.pdf`);
  }

  protected downloadEvidence(row: CollaboratorContractRow): void {
    if (!row.contractId) return;
    this.download(`${row.contractId}:evidence`, this.api.downloadEvidence(row.contractId), `${this.fileBase(row)}-certificado-evidencias.pdf`);
  }

  private download(key: string, req$: Observable<HttpResponse<Blob>>, fallback: string): void {
    if (this.busy()) return;
    this.busy.set(key);
    req$.subscribe({
      next: res => { saveBlobResponse(res, fallback); this.busy.set(null); },
      error: err => {
        this.busy.set(null);
        this.alert.show(err?.status === 404 ? 'El documento no está disponible para este contrato' : 'No se pudo descargar el documento', 'error');
      },
    });
  }

  protected downloadZip(): void {
    if (this.zipping()) return;
    this.zipping.set(true);
    const date = new Date().toISOString().slice(0, 10);
    this.api.exportZip(this.query()).subscribe({
      next: res => {
        saveBlobResponse(res, `contratos-colaboradores-${date}.zip`);
        this.zipping.set(false);
      },
      error: err => {
        this.zipping.set(false);
        this.alert.show(err?.status === 404 ? 'No hay contratos firmados para descargar con este filtro' : 'No se pudo generar el ZIP', 'error');
      },
    });
  }

  private fileBase(row: CollaboratorContractRow): string {
    return (row.fullName || row.email || 'colaborador').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  }

  // ── Enlace de firma ───────────────────────────────────────────────────────

  protected askSendLink(row: CollaboratorContractRow): void {
    this.confirmRow.set(row);
  }

  protected closeConfirm(): void {
    if (!this.sendingLink()) this.confirmRow.set(null);
  }

  protected confirmSendLink(): void {
    const row = this.confirmRow();
    if (!row?.contractId || this.sendingLink()) return;
    this.sendingLink.set(true);
    this.api.sendSigningLink(row.contractId).subscribe({
      next: () => {
        this.sendingLink.set(false);
        this.confirmRow.set(null);
        this.alert.show(`Enlace de firma enviado a ${row.email}`, 'success');
        this.reload();
      },
      error: () => {
        this.sendingLink.set(false);
        this.alert.show('No se pudo enviar el enlace de firma', 'error');
      },
    });
  }
}
