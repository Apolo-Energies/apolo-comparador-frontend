import {
  ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, input, output, signal,
} from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap, tap } from 'rxjs';
import { AlertService, DialogComponent } from '@apolo-energies/ui';
import { PaginatorComponent } from '@apolo-energies/table';
import { TableSkeletonComponent } from '../../../../../shared/components/table-skeleton/table-skeleton.component';
import { CollaboratorInvitationsService } from '../../../../../core/services/collaborator-invitations.service';
import {
  CollaboratorInvitationPage, CollaboratorInvitationQuery, CollaboratorInvitationRow, InvitationStatusFilter,
} from '../../../../../core/models/collaborator-invitation.model';
import {
  INVITATION_FILTERS, canResend, canRevoke, invitationExpiresSoon, invitationStatus, invitationStatusMeta, personTypeLabel,
} from './invitations.helpers';

/** Invitaciones de alta enviadas: estado, reenvío (renueva 14 días) y revocación. */
@Component({
  selector: 'app-invitations-panel',
  standalone: true,
  imports: [DatePipe, DialogComponent, PaginatorComponent, TableSkeletonComponent],
  templateUrl: './invitations-panel.html',
  styleUrls: ['../../collaborator-reviews/noche-legado.css', '../../collaborator-reviews/noche-legado-pg.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvitationsPanel {
  /** Cambia cuando la página crea una invitación nueva: se recarga el listado. */
  readonly reloadKey = input(0);
  /** "Ver contrato" de una invitación completada: la página filtra la pestaña Contratos por ese email. */
  readonly viewContracts = output<string>();

  private readonly api = inject(CollaboratorInvitationsService);
  private readonly alert = inject(AlertService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly filters = INVITATION_FILTERS;
  protected readonly status = signal<InvitationStatusFilter>('All');
  protected readonly searchInput = signal('');
  private readonly search = signal('');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(25);

  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly result = signal<CollaboratorInvitationPage | null>(null);
  protected readonly rows = computed(() => this.result()?.items ?? []);
  protected readonly totalCount = computed(() => this.result()?.totalCount ?? 0);
  protected readonly totalPages = computed(() => Math.max(1, this.result()?.totalPages ?? 1));

  /** Fila con una acción en curso. */
  protected readonly busyId = signal<string | null>(null);
  protected readonly confirmRevoke = signal<CollaboratorInvitationRow | null>(null);

  private readonly reload$ = signal(0);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly statusOf = invitationStatus;
  protected readonly statusMeta = invitationStatusMeta;
  protected readonly canResend = canResend;
  protected readonly canRevoke = canRevoke;
  protected readonly expiresSoon = invitationExpiresSoon;
  protected readonly personTypeLabel = personTypeLabel;

  constructor() {
    inject(DestroyRef).onDestroy(() => { if (this.searchTimer) clearTimeout(this.searchTimer); });
    if (!this.isBrowser) return;

    const query = computed<CollaboratorInvitationQuery>(() => ({
      status: this.status(), search: this.search(), page: this.page(), pageSize: this.pageSize(),
    }));
    toObservable(computed(() => ({ q: query(), n: this.reload$(), k: this.reloadKey() }))).pipe(
      tap(() => { this.loading.set(true); this.error.set(false); }),
      switchMap(({ q }) => this.api.list(q).pipe(catchError(() => of(null)))),
      takeUntilDestroyed(),
    ).subscribe(res => {
      this.loading.set(false);
      if (res) this.result.set(res);
      else this.error.set(true);
    });
  }

  protected reload(): void {
    this.reload$.update(n => n + 1);
  }

  protected setStatus(s: InvitationStatusFilter): void {
    this.status.set(s);
    this.page.set(1);
  }

  protected onSearch(ev: Event): void {
    const value = (ev.target as HTMLInputElement).value;
    this.searchInput.set(value);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      if (value.trim() === this.search()) return;
      this.search.set(value.trim());
      this.page.set(1);
    }, 350);
  }

  protected clearSearch(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchInput.set('');
    this.search.set('');
    this.page.set(1);
  }

  protected onPageSize(size: number): void {
    this.pageSize.set(size);
    this.page.set(1);
  }

  protected resend(row: CollaboratorInvitationRow): void {
    if (this.busyId()) return;
    this.busyId.set(row.id);
    this.api.resend(row.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.alert.show(`Invitación reenviada a ${row.email}`, 'success');
        this.reload();
      },
      error: err => {
        this.busyId.set(null);
        this.alert.show(err?.status === 409
          ? 'Esta invitación ya se ha completado o se ha revocado'
          : 'No se pudo reenviar la invitación', 'error');
        if (err?.status === 409) this.reload();
      },
    });
  }

  protected askRevoke(row: CollaboratorInvitationRow): void {
    this.confirmRevoke.set(row);
  }

  protected closeRevoke(): void {
    if (!this.busyId()) this.confirmRevoke.set(null);
  }

  protected revoke(): void {
    const row = this.confirmRevoke();
    if (!row || this.busyId()) return;
    this.busyId.set(row.id);
    this.api.revoke(row.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.confirmRevoke.set(null);
        this.alert.show(`Invitación a ${row.email} revocada: el enlace ya no funciona`, 'success');
        this.reload();
      },
      error: () => {
        this.busyId.set(null);
        this.alert.show('No se pudo revocar la invitación', 'error');
      },
    });
  }
}
