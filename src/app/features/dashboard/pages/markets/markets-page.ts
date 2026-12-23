import { ChangeDetectionStrategy, Component, NgZone, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { MarketDataService } from '../../../../core/services/market-data.service';
import { MarketKpis, MarketSeries, MarketSeriesPoint, MarketSpot } from '../../../../core/models/market-data.model';
import { NcAreaComponent, NcBarsComponent } from '../home/noche-charts';
import { environment } from '../../../../../environments/environment';
import { GlobalLoadingService } from '../../../../core/services/global-loading.service';

type MKey = 'omie' | 'gas' | 'brent';
interface Market { key: MKey; label: string; src: string; unit: string; spot: MarketSpot | null; points: MarketSeriesPoint[]; demo: boolean }

const nf2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dShort = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const dLong = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Serie de ejemplo SOLO para el entorno local de diseño (sin conexión a los proveedores de mercado):
 * se usa cuando el backend local no devuelve puntos. Nunca en producción.
 */
function demoSeries(base: number, amp: number, seed: number, days = 90): MarketSeriesPoint[] {
  const out: MarketSeriesPoint[] = []; let s = seed; const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  let v = base;
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    v = v + (rnd() - .5) * amp * .35 + (base - v) * .08 + Math.sin(i / 9) * amp * .06;
    out.push({ date: d.toISOString().slice(0, 10), value: Math.max(base * .35, +v.toFixed(2)) });
  }
  return out;
}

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
  readonly range = signal<30 | 60 | 90>(90);
  readonly ranges = [30, 60, 90] as const;
  private readonly allowDemo = !environment.production;

  readonly markets = computed<Market[]>(() => {
    const k = this.kpis();
    const mk = (key: MKey, label: string, src: string, unit: string, spot: MarketSpot | null, pts: MarketSeriesPoint[] | undefined, b: number, a: number, seed: number): Market => {
      const real = (pts ?? []).filter(p => p.value != null);
      const demo = !real.length && this.allowDemo;
      return { key, label, src, unit: spot?.unit || unit, spot, points: real.length ? real : demo ? demoSeries(b, a, seed) : [], demo };
    };
    return [
      mk('omie', 'Electricidad', 'OMIE · spot', '€/MWh', k?.electricity ?? null, this.electricitySeries()?.points, 78, 28, 7),
      mk('gas', 'Gas', 'MIBGAS · spot', '€/MWh', k?.gas ?? null, this.gasSeries()?.points, 31, 5, 11),
      mk('brent', 'Petróleo', 'Brent', '$/bbl', k?.brent ?? null, undefined, 74, 6, 23),
    ];
  });

  /** Cifra de cada mercado: el spot del backend o, si falta, el último punto de la serie. */
  readonly tiles = computed(() => this.markets().map(m => {
    const pts = m.points;
    // Un spot a 0 es «sin dato» (el backend local no tiene precios): entonces manda la serie.
    const sp = m.spot && m.spot.currentValue > 0 ? m.spot : null;
    const last = sp?.currentValue ?? (pts.length ? pts[pts.length - 1].value : null);
    const prev = sp?.previousValue ?? (pts.length > 1 ? pts[pts.length - 2].value : null);
    const ch = sp?.changePercent ?? (last != null && prev ? ((last - prev) / prev) * 100 : null);
    return { ...m, last, ch, spark: this.spark(pts.slice(-30).map(p => p.value)) };
  }));

  readonly cur = computed(() => this.tiles().find(t => t.key === this.sel())!);
  readonly win = computed(() => this.cur().points.slice(-this.range()));
  readonly stats = computed(() => {
    const p = this.win(); if (!p.length) return null;
    const vs = p.map(x => x.value);
    const min = Math.min(...vs), max = Math.max(...vs), avg = vs.reduce((a, b) => a + b, 0) / vs.length;
    const last = this.cur().last ?? vs[vs.length - 1];
    const first = vs[0];
    const pos = max > min ? ((last - min) / (max - min)) * 100 : 50;
    const avgPos = max > min ? ((avg - min) / (max - min)) * 100 : 50;
    const vsAvg = avg ? ((last - avg) / avg) * 100 : 0;
    const iMin = vs.indexOf(min), iMax = vs.indexOf(max);
    return { min, max, avg, last, pos, avgPos, vsAvg, ch: first ? ((last - first) / first) * 100 : null, dMin: p[iMin].date, dMax: p[iMax].date };
  });
  /** Para las gráficas del Panel: fechas, precio diario y media del periodo. */
  readonly area = computed(() => {
    const w = this.win(), avg = this.stats()?.avg ?? 0;
    return { dates: w.map(p => new Date(p.date)), values: w.map(p => p.value), avg: w.map(() => +avg.toFixed(2)) };
  });
  readonly weekBars = computed(() => {
    const pts = this.cur().points; const d: Date[] = [], v: number[] = [];
    for (let i = pts.length; i > 0 && d.length < 12; i -= 7) {
      const w = pts.slice(Math.max(0, i - 7), i); if (!w.length) break;
      d.unshift(new Date(w[0].date)); v.unshift(+(w.reduce((a, b) => a + b.value, 0) / w.length).toFixed(2));
    }
    return { dates: d, values: v };
  });
  readonly chart = computed(() => ({ labels: this.win().map(p => dShort.format(new Date(p.date)).replace('.', '')), values: this.win().map(p => p.value) }));

  /** Medias semanales de las últimas 12 semanas. */
  readonly weeks = computed(() => {
    const pts = this.cur().points; const out: { l: string; v: number }[] = [];
    for (let i = pts.length; i > 0 && out.length < 12; i -= 7) {
      const w = pts.slice(Math.max(0, i - 7), i); if (!w.length) break;
      out.unshift({ l: dShort.format(new Date(w[0].date)).replace('.', ''), v: +(w.reduce((a, b) => a + b.value, 0) / w.length).toFixed(2) });
    }
    return { labels: out.map(x => x.l), values: out.map(x => x.v) };
  });

  /** Días más caros y más baratos del rango elegido. */
  readonly extremes = computed(() => {
    const p = [...this.win()].sort((a, b) => b.value - a.value);
    const f = (x: MarketSeriesPoint) => ({ d: dLong.format(new Date(x.date)).replace('.', ''), v: x.value });
    return { hi: p.slice(0, 5).map(f), lo: p.slice(-5).reverse().map(f) };
  });

  /** Variación de cada mercado a 7, 30 y 90 días. */
  readonly table = computed(() => this.tiles().map(t => {
    const vs = t.points.map(p => p.value); const last = t.last ?? vs[vs.length - 1];
    const ch = (n: number) => (vs.length > n && vs[vs.length - 1 - n] ? ((last - vs[vs.length - 1 - n]) / vs[vs.length - 1 - n]) * 100 : null);
    return { key: t.key, label: t.label, src: t.src, unit: t.unit, last, d7: ch(7), d30: ch(30), d90: ch(vs.length - 1) };
  }));
  readonly anyDemo = computed(() => this.markets().some(m => m.demo));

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

  private spark(vs: number[]): string {
    if (vs.length < 2) return '';
    const min = Math.min(...vs), max = Math.max(...vs), r = max - min || 1;
    return vs.map((v, i) => `${i ? 'L' : 'M'} ${(i / (vs.length - 1)) * 100} ${30 - ((v - min) / r) * 26 - 2}`).join(' ');
  }
  n2(v: number | null | undefined): string { return v == null ? '—' : nf2.format(v); }
  pc(v: number | null | undefined): string { return v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf1.format(Math.abs(v))} %`; }
}
