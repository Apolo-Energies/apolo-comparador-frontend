import {
  ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal,
} from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap, tap } from 'rxjs';
import { PaginatorComponent } from '@apolo-energies/table';
import { PageHeaderComponent } from '../../../../shared/ui/page-header/page-header';
import { TabsComponent, TabOption } from '../../../../shared/ui/tabs/tabs';
import { TableSkeletonComponent } from '../../../../shared/components/table-skeleton/table-skeleton.component';
import { CollaboratorReviewsService } from '../../../../core/services/collaborator-reviews.service';
import { ReviewPage, ReviewQuery, ReviewStatusFilter } from '../../../../core/models/collaborator-review.model';
import { REVIEW_FILTERS, isReviewFilter, personTypeLabel, reviewStatusMeta } from './collaborator-reviews.helpers';

/**
 * Revisión de altas: colaboradores invitados que han enviado sus datos y documentos y esperan
 * a que un Master valide cada documento y apruebe el alta (hasta entonces no tienen acceso).
 */
import { ReviewRecipientsDialog } from './review-recipients-dialog/review-recipients-dialog';
@Component({
  selector: 'app-collaborator-reviews-page',
  standalone: true,
  imports: [DatePipe, RouterLink, PaginatorComponent, PageHeaderComponent, TabsComponent, TableSkeletonComponent, ReviewRecipientsDialog],
  templateUrl: './collaborator-reviews-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollaboratorReviewsPage {
  private readonly api = inject(CollaboratorReviewsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly destroyRef = inject(DestroyRef);

  /** Diálogo de quién recibe el aviso de nueva alta pendiente de revisión. */
  protected readonly recipientsOpen = signal(false);

  protected readonly status = signal<ReviewStatusFilter>('Pending');
  protected readonly searchInput = signal('');
  private readonly search = signal('');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(20);

  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly result = signal<ReviewPage | null>(null);
  protected readonly rows = computed(() => this.result()?.items ?? []);
  protected readonly total = computed(() => this.result()?.total ?? 0);
  protected readonly totalPages = computed(() => {
    const r = this.result();
    return r ? Math.max(1, Math.ceil(r.total / Math.max(1, r.pageSize || this.pageSize()))) : 1;
  });

  /** Pestañas con el número de altas de cada estado (los cuenta el backend en cada consulta). */
  protected readonly tabs = computed<TabOption[]>(() => {
    const c = this.result()?.counts;
    const n = (v: number | undefined) => (c && v != null ? ` (${v})` : '');
    return REVIEW_FILTERS.map(f => ({
      value: f.value,
      label: f.label + (f.value === 'Pending' ? n(c?.pending)
        : f.value === 'ChangesRequested' ? n(c?.changesRequested)
        : f.value === 'Approved' ? n(c?.approved) : ''),
    }));
  });

  private readonly query = computed<ReviewQuery>(() => ({
    status: this.status(), search: this.search(), page: this.page(), pageSize: this.pageSize(),
  }));
  private readonly reload$ = signal(0);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly statusMeta = reviewStatusMeta;
  protected readonly personTypeLabel = personTypeLabel;

  constructor() {
    // ?estado= conserva la pestaña al volver del detalle.
    const initial = this.route.snapshot.queryParamMap.get('estado');
    if (isReviewFilter(initial)) this.status.set(initial);

    this.destroyRef.onDestroy(() => { if (this.searchTimer) clearTimeout(this.searchTimer); });
    if (!this.isBrowser) return;

    toObservable(computed(() => ({ q: this.query(), n: this.reload$() }))).pipe(
      tap(() => { this.loading.set(true); this.error.set(false); }),
      switchMap(({ q }) => this.api.list(q).pipe(catchError(() => of(null)))),
      takeUntilDestroyed(),
    ).subscribe(res => {
      this.loading.set(false);
      if (res) this.result.set(res);
      else this.error.set(true);
    });
  }

  protected onTab(value: string): void {
    if (!isReviewFilter(value)) return;
    this.status.set(value);
    this.page.set(1);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { estado: value === 'Pending' ? null : value },
      replaceUrl: true,
    });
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

  protected reload(): void {
    this.reload$.update(n => n + 1);
  }

  protected emptyText(): string {
    if (this.search()) return 'No hay altas que coincidan con la búsqueda';
    switch (this.status()) {
      case 'Pending':          return 'No hay altas pendientes de revisión';
      case 'ChangesRequested': return 'No hay altas esperando correcciones del colaborador';
      case 'Approved':         return 'Aún no se ha aprobado ninguna alta';
      default:                 return 'Aún no hay altas para revisar';
    }
  }
}
