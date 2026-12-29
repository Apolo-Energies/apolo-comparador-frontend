import { ChangeDetectionStrategy, Component, NgZone, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { MarketDataService } from '../../../../core/services/market-data.service';
import { MarketKpis, MarketSeries, MarketSeriesPoint, MarketSpot } from '../../../../core/models/market-data.model';
import { NcAreaComponent, NcBarsComponent } from '../../../../shared/ui/charts/noche-charts';
import { GlobalLoadingService } from '../../../../core/services/global-loading.service';

type MKey = 'omie' | 'gas' | 'co2' | 'brent';
type Range = 30 | 60 | 90;
/** CO2 y Brent solo traen la cotización del día (sin serie): se ven como cualquier mercado sin datos. */
interface Market { key: MKey; label: string; src: string; unit: string; spot: MarketSpot | null; points: MarketSeriesPoint[] }

const nf2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dLong = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const day = (iso: string) => dLong.format(new Date(iso)).replace(/\./g, '');

/** Mercado: cifras de cada mercado, gráfica del elegido y estadísticas del rango, con las piezas del Panel. */
@Component({
  selector: 'app-markets-page',
  standalone: true,
  imports: [NcAreaComponent, NcBarsComponent],
  templateUrl: './markets-page.html',
  styleUrl: './markets-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketsPageComponent implements OnInit {
  private readonly marketData    = inject(MarketDataService);
  private readonly platformId    = inject(PLATFORM_ID);
  private readonly zone          = inject(NgZone);
  private readonly globalLoading = inject(GlobalLoadingService);

  readonly kpis = signal<MarketKpis | null>(null);
  readonly electricitySeries = signal<MarketSeries | null>(null);
  readonly gasSeries = signal<MarketSeries | null>(null);

  readonly kpisLoading = signal(true);
  readonly electricityLoading = signal(true);
  readonly gasLoading = signal(true);
  readonly error = signal<string | null>(null);
  readonly loading = computed(() => this.kpisLoading() || this.electricityLoading() || this.gasLoading());

  readonly sel = signal<MKey>('omie');
  readonly range = signal<Range>(90);
  readonly ranges: readonly Range[] = [30, 60, 90];

  readonly markets = computed<Market[]>(() => {
    const k = this.kpis();
    const mk = (key: MKey, label: string, src: string, unit: string, spot: MarketSpot | null, series: MarketSeries | null | undefined): Market => ({
      key, label, src, spot,
      unit: spot?.unit || series?.unit || unit,
      points: (series?.points ?? []).filter(p => p.value != null),
    });
    return [
      mk('omie', 'Electricidad', 'OMIE · spot', '€/MWh', k?.electricity ?? null, this.electricitySeries()),
      mk('gas', 'Gas', 'MIBGAS · spot', '€/MWh', k?.gas ?? null, this.gasSeries()),
      mk('co2', 'CO2', 'EU ETS', '€/t', k?.co2 ?? null, null),
      mk('brent', 'Petróleo', 'Brent', '$/bbl', k?.brent ?? null, null),
    ];
  });

  /** Cifra de cada mercado: el spot del backend o, si falta, el último punto de la serie. */
  readonly tiles = computed(() => this.markets().map(m => {
    const pts = m.points;
    // Un spot a 0 es «sin dato»: entonces manda la serie.
    const sp = m.spot && m.spot.currentValue > 0 ? m.spot : null;
    const last = sp?.currentValue ?? (pts.length ? pts[pts.length - 1].value : null);
    const prev = sp ? sp.previousValue : pts.length > 1 ? pts[pts.length - 2].value : null;
    const ch = sp?.changePercent ?? (last != null && prev ? ((last - prev) / prev) * 100 : null);
    return { ...m, last, ch };
  }));

  readonly cur = computed(() => this.tiles().find(t => t.key === this.sel()) ?? this.tiles()[0]);
  readonly win = computed(() => this.cur().points.slice(-this.range()));

  readonly stats = computed(() => {
    const p = this.win();
    if (!p.length) return null;
    const vs = p.map(x => x.value);
    const min = Math.min(...vs), max = Math.max(...vs), avg = vs.reduce((a, b) => a + b, 0) / vs.length;
    const last = this.cur().last ?? vs[vs.length - 1];
    const first = vs[0];
    const span = max - min;
    const clamp = (v: number) => Math.min(100, Math.max(0, v));
    return {
      min, max, avg, last,
      pos: span ? clamp(((last - min) / span) * 100) : 50,
      avgPos: span ? clamp(((avg - min) / span) * 100) : 50,
      vsAvg: avg ? ((last - avg) / avg) * 100 : 0,
      ch: first ? ((last - first) / first) * 100 : null,
    };
  });

  /** Gráfica de área: fechas, precio diario y media del periodo. */
  readonly area = computed(() => {
    const w = this.win(), avg = +(this.stats()?.avg ?? 0).toFixed(2);
    return { dates: w.map(p => new Date(p.date)), values: w.map(p => p.value), avg: w.map(() => avg) };
  });

  /** Medias semanales de las últimas 12 semanas. */
  readonly weekBars = computed(() => {
    const pts = this.cur().points;
    const dates: Date[] = [], values: number[] = [];
    for (let i = pts.length; i > 0 && dates.length < 12; i -= 7) {
      const w = pts.slice(Math.max(0, i - 7), i);
      dates.unshift(new Date(w[0].date));
      values.unshift(+(w.reduce((a, b) => a + b.value, 0) / w.length).toFixed(2));
    }
    return { dates, values };
  });

  /** Cinco días más caros y más baratos del rango elegido. */
  readonly extremes = computed(() => {
    const p = [...this.win()].sort((a, b) => b.value - a.value);
    const f = (x: MarketSeriesPoint) => ({ d: day(x.date), v: x.value });
    return { hi: p.slice(0, 5).map(f), lo: p.slice(-5).reverse().map(f) };
  });

  /** Variación de cada mercado a 7, 30 y 90 días. */
  readonly table = computed(() => this.tiles().map(t => {
    const vs = t.points.map(p => p.value);
    const last = t.last ?? vs[vs.length - 1];
    const ch = (n: number) => (last != null && vs.length > n && vs[vs.length - 1 - n] ? ((last - vs[vs.length - 1 - n]) / vs[vs.length - 1 - n]) * 100 : null);
    return { key: t.key, label: t.label, unit: t.unit, last, d7: ch(7), d30: ch(30), d90: ch(vs.length - 1) };
  }));

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.zone.runOutsideAngular(() => queueMicrotask(() => this.loadAll()));
  }

  private loadAll(): void {
    this.globalLoading.start();
    this.marketData.getKpis().subscribe({
      next: k => { this.kpis.set(k); this.kpisLoading.set(false); this.globalLoading.stop(); },
      error: () => { this.error.set('No se pudieron cargar los precios de mercado'); this.kpisLoading.set(false); this.globalLoading.stop(); },
    });
    this.globalLoading.start();
    this.marketData.getElectricityFutures(90).subscribe({
      next: s => { this.electricitySeries.set(s); this.electricityLoading.set(false); this.globalLoading.stop(); },
      error: () => { this.electricityLoading.set(false); this.globalLoading.stop(); },
    });
    this.globalLoading.start();
    this.marketData.getGasFutures(90).subscribe({
      next: s => { this.gasSeries.set(s); this.gasLoading.set(false); this.globalLoading.stop(); },
      error: () => { this.gasLoading.set(false); this.globalLoading.stop(); },
    });
  }

  n2(v: number | null | undefined): string { return v == null ? '—' : nf2.format(v); }
  pc(v: number | null | undefined): string { return v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf1.format(Math.abs(v))} %`; }
  abs(v: number): string { return `${nf1.format(Math.abs(v))} %`; }
}
