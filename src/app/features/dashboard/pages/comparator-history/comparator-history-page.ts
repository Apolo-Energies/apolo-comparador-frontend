import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, isDevMode, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { HistoryItem, HistoryService } from '../../../../core/services/history.service';
import { PagerComponent } from '../../../../shared/ui/pager/pager';

/**
 * Historial de comparaciones dentro del Comparador (21-12-2026).
 * Usa el mismo listado que Analítica › Historial. En la copia local, si no hay ninguna,
 * muestra unas filas de ejemplo para ver el diseño.
 */
@Component({
  selector: 'app-comparator-history-page',
  standalone: true,
  imports: [RouterLink, PagerComponent],
  templateUrl: './comparator-history-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparatorHistoryPage {
  private readonly history = inject(HistoryService);

  readonly q = signal('');
  readonly from = signal('');
  readonly to = signal('');
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly exporting = signal(false);
  readonly rows = signal<HistoryItem[]>([]);
  readonly sample = signal(false);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));

  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() { if (isPlatformBrowser(inject(PLATFORM_ID))) this.load(); }

  onQuery(v: string): void {
    this.q.set(v);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.page.set(1); this.load(); }, 350);
  }
  onDate(which: 'from' | 'to', v: string): void { (which === 'from' ? this.from : this.to).set(v); this.page.set(1); this.load(); }
  clear(): void { this.q.set(''); this.from.set(''); this.to.set(''); this.page.set(1); this.load(); }
  readonly hasFilters = computed(() => !!(this.q() || this.from() || this.to()));
  onPage(p: number): void { this.page.set(p); this.load(); }
  onPageSize(s: number): void { this.pageSize.set(s); this.page.set(1); this.load(); }

  private load(): void {
    const q = this.q().trim();
    const isCups = /^ES/i.test(q);
    const start = this.from() || undefined, end = this.to() || undefined;
    this.loading.set(true);
    this.history.getByFilters({
      cups: isCups ? q.toUpperCase() : undefined,
      fullName: !isCups && q ? q : undefined,
      startDate: start ?? end, endDate: end ?? start,
      page: this.page(), pageSize: this.pageSize(),
    }).subscribe({
      next: res => { this.fill(res.items, res.totalCount); },
      error: () => { this.fill([], 0); },
    });
  }

  private fill(items: HistoryItem[], total: number): void {
    const demo = isDevMode() && items.length === 0 && !this.hasFilters();
    this.sample.set(demo);
    this.rows.set(demo ? SAMPLE : items);
    this.total.set(demo ? SAMPLE.length : total);
    this.loading.set(false);
  }

  onExport(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.history.downloadExcel().subscribe({
      next: blob => {
        this.exporting.set(false);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = 'historial-comparaciones.xlsx'; a.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.exporting.set(false),
    });
  }

  day(iso: string): string { return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }); }
  hour(iso: string): string { return new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }); }
  kwh(v: number): string { return Math.round(v).toLocaleString('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions) + ' kWh'; }
  initials(n?: string): string { return (n ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase(); }
}

const mk = (i: number, name: string, cups: string, kwh: number, daysAgo: number): HistoryItem => {
  const d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(9 + (i * 3) % 9, (i * 17) % 60);
  return { id: 'ej-' + i, userId: 'u' + i, user: { id: 'u' + i, fullName: name, email: '', isEnergyExpert: false, isActive: true, role: 0, providerId: 0 },
    fileId: '', file: null, cups, annualConsumption: kwh, createdAt: d.toISOString() };
};
const SAMPLE: HistoryItem[] = [
  mk(1, 'Laura Martín', 'ES0021000007824612DD', 3731, 0),
  mk(2, 'Laura Martín', 'ES0031405412236001QK', 12840, 1),
  mk(3, 'Pablo Ruiz', 'ES0022000008342591WL', 2410, 2),
  mk(4, 'Marta Gil', 'ES0021000013829011GX', 48230, 4),
  mk(5, 'Pablo Ruiz', 'ES0026000000123987TR', 5120, 6),
  mk(6, 'Marta Gil', 'ES0031101529837002MN', 3390, 9),
  mk(7, 'Laura Martín', 'ES0021000002233445PP', 7605, 13),
];
