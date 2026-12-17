import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';
import { AlertComponent, AlertService } from '@apolo-energies/ui';
import { PaginatorComponent } from '@apolo-energies/table';
import { PageHeaderComponent } from '../../../../shared/ui/page-header/page-header';
import { TableSkeletonComponent } from '../../../../shared/components/table-skeleton/table-skeleton.component';
import { PublicLead, PublicLeadsPage as LeadsPageData, PublicLeadsService } from '../../../../core/services/public-leads.service';

const EUR = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/**
 * Master — "Leads web": cada visitante del comparador de apoloenergies.es que dejó sus datos para
 * descargar el PDF. El titular de la factura vive en la ficha de cliente (customers).
 */
@Component({
  selector: 'app-public-leads-page',
  standalone: true,
  imports: [DatePipe, AlertComponent, PaginatorComponent, PageHeaderComponent, TableSkeletonComponent],
  templateUrl: './public-leads-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicLeadsPage {
  private readonly api = inject(PublicLeadsService);
  private readonly alert = inject(AlertService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly searchInput = signal('');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(20);
  private readonly reloadKey = signal(0);

  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly data = signal<LeadsPageData | null>(null);
  protected readonly openingPdf = signal<string | null>(null);

  protected readonly rows = computed(() => this.data()?.items ?? []);
  protected readonly totalCount = computed(() => this.data()?.total ?? 0);
  protected readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalCount() / this.pageSize())));

  constructor() {
    if (!this.isBrowser) return;

    const search$ = toObservable(this.searchInput).pipe(
      debounceTime(300),
      map(s => s.trim()),
      distinctUntilChanged(),
      tap(() => this.page.set(1)),
    );

    combineLatest([search$, toObservable(this.page), toObservable(this.pageSize), toObservable(this.reloadKey)]).pipe(
      debounceTime(0),
      tap(() => { this.loading.set(true); this.error.set(false); }),
      switchMap(([search, page, size]) => this.api.list(page, size, search).pipe(
        catchError(() => { this.error.set(true); return of(null); }),
      )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(res => {
      if (res) this.data.set(res);
      this.loading.set(false);
    });
  }

  protected onSearch(event: Event): void {
    this.searchInput.set((event.target as HTMLInputElement).value);
  }

  protected clearSearch(): void {
    this.searchInput.set('');
  }

  protected onPageSize(size: number): void {
    this.pageSize.set(size);
    this.page.set(1);
  }

  protected reload(): void {
    this.reloadKey.update(k => k + 1);
  }

  protected openPdf(lead: PublicLead): void {
    if (this.openingPdf()) return;
    // La pestaña se abre en el clic (si no, el navegador la bloquea) y se le pone la URL firmada al llegar.
    const tab = window.open('', '_blank');
    this.openingPdf.set(lead.id);
    this.api.pdfUrl(lead.id).subscribe({
      next: ({ url }) => {
        if (tab) { tab.opener = null; tab.location.href = url; } else { window.location.href = url; }
        this.openingPdf.set(null);
      },
      error: () => {
        tab?.close();
        this.openingPdf.set(null);
        this.alert.show('No se pudo abrir el PDF de este lead', 'error');
      },
    });
  }

  protected formatSavings(lead: PublicLead): string {
    if (lead.annualSavings == null) return '—';
    const pct = lead.savingsPercent == null ? '' : ` · ${lead.savingsPercent.toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`;
    return `${EUR.format(lead.annualSavings)}/año${pct}`;
  }
}
