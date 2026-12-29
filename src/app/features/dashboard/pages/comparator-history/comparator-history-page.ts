import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '@apolo-energies/auth';
import { HistoryItem, HistoryService } from '../../../../core/services/history.service';
import { getUserRoles } from '../../../../core/helpers/auth.utils';
import { PagerComponent } from '../../../../shared/ui/pager/pager';
import { saveBlob } from '../../../../core/helpers/download.utils';
import { fmtDayYear, fmtHour, fmtInt } from '../../../../core/helpers/format';


/**
 * Historial de comparaciones, como pestaña del Comparador. Mismo listado que Analítica › Historial
 * (GET /comparison-history): el token ya es el de la cartera que se está viendo.
 */
@Component({
  selector: 'app-comparator-history-page',
  imports: [RouterLink, PagerComponent],
  templateUrl: './comparator-history-page.html',
  styleUrl: './comparator-history-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparatorHistoryPage {
  private readonly history = inject(HistoryService);

  /** Exportar descarga el historial de todos los colaboradores: solo Master (el backend lo exige). */
  readonly canExport = getUserRoles(inject(AuthService).currentUser()).includes('Master');

  readonly q         = signal('');
  readonly from      = signal('');
  readonly to        = signal('');
  readonly page      = signal(1);
  readonly pageSize  = signal(10);
  readonly total     = signal(0);
  readonly loading   = signal(false);
  readonly error     = signal(false);
  readonly exporting = signal(false);
  readonly exportError = signal(false);
  readonly rows      = signal<HistoryItem[]>([]);

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  readonly hasFilters = computed(() => !!(this.q().trim() || this.from() || this.to()));
  readonly countLabel = computed(() => {
    const n = this.total();
    return `${n} ${n === 1 ? 'comparación' : 'comparaciones'}`;
  });

  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => { if (this.timer) clearTimeout(this.timer); });
    if (isPlatformBrowser(inject(PLATFORM_ID))) this.load();
  }

  onQuery(v: string): void {
    this.q.set(v);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.page.set(1); this.load(); }, 350);
  }

  onDate(which: 'from' | 'to', v: string): void {
    (which === 'from' ? this.from : this.to).set(v);
    this.page.set(1);
    this.load();
  }

  clear(): void {
    this.q.set(''); this.from.set(''); this.to.set('');
    this.page.set(1);
    this.load();
  }

  onPage(p: number): void { this.page.set(p); this.load(); }
  onPageSize(s: number): void { this.pageSize.set(s); this.page.set(1); this.load(); }

  /** Una sola búsqueda: si empieza por «ES» es un CUPS; si no, el nombre del colaborador. */
  load(): void {
    const q = this.q().trim();
    const isCups = /^ES/i.test(q);
    const start = this.from() || undefined;
    const end   = this.to()   || undefined;
    this.loading.set(true);
    this.error.set(false);
    this.history.getByFilters({
      cups:      isCups ? q.toUpperCase() : undefined,
      fullName:  !isCups && q ? q : undefined,
      startDate: start ?? end,
      endDate:   end ?? start,
      page:      this.page(),
      pageSize:  this.pageSize(),
    }).subscribe({
      next: res => {
        this.rows.set(res.items);
        this.total.set(res.totalCount);
        this.loading.set(false);
      },
      error: () => {
        this.rows.set([]);
        this.total.set(0);
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }

  onExport(): void {
    if (!this.canExport || this.exporting()) return;
    this.exporting.set(true);
    this.exportError.set(false);
    this.history.downloadExcel().subscribe({
      next: blob => {
        this.exporting.set(false);
        saveBlob(blob, 'historial-comparaciones.xlsx');
      },
      error: () => { this.exporting.set(false); this.exportError.set(true); },
    });
  }

  day(iso: string): string { return fmtDayYear(new Date(iso)); }
  hour(iso: string): string { return fmtHour(new Date(iso)); }
  kwh(v: number): string { return `${fmtInt(v)} kWh`; }
  initials(n?: string): string {
    return (n ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase() || '?';
  }
}
