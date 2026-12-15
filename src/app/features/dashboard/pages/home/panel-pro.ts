import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, PLATFORM_ID,
  afterNextRender, computed, effect, inject, input, signal, viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Chart, ChartConfiguration, Plugin } from 'chart.js';
import { ContratoClienteRow } from '../../../../core/models/contrato.model';
import { TramitacionItem } from '../../../../core/services/tramitacion.service';

/**
 * Panel de control con gráficas de Chart.js: tarjetas con variación frente a los
 * 30 días anteriores y minigráfico, evolución con dos ejes, altas apiladas por
 * estado y reparto por tarifa en anillos. Todo se calcula con la cartera local.
 */
const BLUE = '#2F6FE0';
const GREEN = '#12A26A';
const VIOLET = '#7A5AF8';
const RED = '#E0675A';
const GRUPO_COL = { activo: '#12A26A', curso: '#2F6FE0', fin: '#C3CAD4', rech: '#EF8B7F' } as const;
const GRUPO_LBL = { activo: 'Activos', curso: 'En curso', fin: 'Bajas y finalizados', rech: 'Rechazados' } as const;
type Grupo = keyof typeof GRUPO_COL;
const GRUPO_DE: Record<string, Grupo> = {
  PREVIO: 'curso', PARA_ESTUDIO: 'curso', PARA_FIRMA: 'curso', PARA_TRAMITAR: 'curso', CONFIRMADO: 'curso', VALIDO: 'curso',
  ACTIVO: 'activo', FINALIZADO: 'fin', BAJA: 'fin', KO: 'rech', DESESTIMADO: 'rech', ANULADO: 'rech',
};
const TARIFA_COL = ['#2F6FE0', '#12A26A', '#7A5AF8', '#F2A93B', '#20B5C9', '#C3CAD4'];

const nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const pctS = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1, signDisplay: 'exceptZero' });
const mesF = new Intl.DateTimeFormat('es-ES', { month: 'short' });
const mesL = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' });
const DAY = 86_400_000;

@Component({
  selector: 'app-panel-pro',
  standalone: true,
  templateUrl: './panel-pro.html',
  styleUrl: './panel-pro.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelProComponent implements OnDestroy {
  readonly rows = input.required<ContratoClienteRow[]>();
  readonly inc = input<TramitacionItem[] | null>(null);

  private readonly platformId = inject(PLATFORM_ID);
  private lib: typeof import('chart.js') | null = null;
  private charts: Chart[] = [];
  private readonly ready = signal(false);

  readonly range = signal<6 | 12>(12);

  readonly cvEvo = viewChild<ElementRef<HTMLCanvasElement>>('cvEvo');
  readonly cvAltas = viewChild<ElementRef<HTMLCanvasElement>>('cvAltas');
  readonly cvTarC = viewChild<ElementRef<HTMLCanvasElement>>('cvTarC');
  readonly cvTarK = viewChild<ElementRef<HTMLCanvasElement>>('cvTarK');
  readonly cvS0 = viewChild<ElementRef<HTMLCanvasElement>>('cvS0');
  readonly cvS1 = viewChild<ElementRef<HTMLCanvasElement>>('cvS1');
  readonly cvS2 = viewChild<ElementRef<HTMLCanvasElement>>('cvS2');

  constructor() {
    afterNextRender(async () => {
      if (!isPlatformBrowser(this.platformId)) return;
      const m = await import('chart.js');
      m.Chart.register(...m.registerables);
      this.lib = m;
      this.ready.set(true);
    });
    effect(() => {
      if (!this.ready()) return;
      this.meses(); this.tarifas(); this.range();
      this.draw();
    });
  }

  ngOnDestroy(): void { this.charts.forEach(c => c.destroy()); }

  private cupsOf(r: ContratoClienteRow): number { return r.CUPS?.length || 1; }
  private grupo(r: ContratoClienteRow): Grupo | undefined { return GRUPO_DE[(r.EstadoResumen ?? '').toUpperCase()]; }

  // ── Datos ────────────────────────────────────────────────────────────────
  readonly totals = computed(() => {
    let cups = 0, kwh = 0, actCups = 0, actKwh = 0, luz = 0, gas = 0;
    for (const r of this.rows()) {
      const c = this.cupsOf(r), k = r.ConsumoTotal || 0;
      cups += c; kwh += k;
      if (this.grupo(r) === 'activo') { actCups += c; actKwh += k; }
      if (r.TipoEnergia === 'gas') gas += c; else luz += c;
    }
    return { cups, kwh, actCups, actKwh, luz, gas };
  });

  /** Altas de los últimos 30 días frente a los 30 anteriores. */
  readonly ventana = computed(() => {
    const now = Date.now();
    const a = { cups: 0, kwh: 0 }, b = { cups: 0, kwh: 0 };
    for (const r of this.rows()) {
      const t = r.FechaCreacion ? Date.parse(r.FechaCreacion) : NaN;
      if (Number.isNaN(t)) continue;
      const d = (now - t) / DAY;
      const w = d >= 0 && d < 30 ? a : d >= 30 && d < 60 ? b : null;
      if (w) { w.cups += this.cupsOf(r); w.kwh += r.ConsumoTotal || 0; }
    }
    const ch = (x: number, y: number) => (y ? ((x - y) / y) * 100 : null);
    const avgA = a.cups ? a.kwh / a.cups : 0, avgB = b.cups ? b.kwh / b.cups : 0;
    return { a, b, dCups: ch(a.cups, b.cups), dKwh: ch(a.kwh, b.kwh), avgA, dAvg: ch(avgA, avgB) };
  });

  readonly meses = computed(() => {
    const now = new Date();
    const months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 11 + i, 1));
    const key = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
    const acc = new Map(months.map(m => [key(m), { cups: 0, kwh: 0, activo: 0, curso: 0, fin: 0, rech: 0 }]));
    let baseC = 0, baseK = 0;
    const first = key(months[0]);
    for (const r of this.rows()) {
      const k = (r.FechaCreacion ?? '').slice(0, 7);
      const c = this.cupsOf(r), kw = r.ConsumoTotal || 0;
      if (k && k < first) { baseC += c; baseK += kw; continue; }
      const a = acc.get(k); if (!a) continue;
      a.cups += c; a.kwh += kw;
      const g = this.grupo(r); if (g) a[g] += c;
    }
    let cc = baseC, ck = baseK;
    return months.map(x => {
      const a = acc.get(key(x))!; cc += a.cups; ck += a.kwh;
      return { key: key(x), label: mesF.format(x).replace('.', ''), long: mesL.format(x), ...a, cumC: cc, cumK: ck };
    });
  });

  readonly resumen12 = computed(() => {
    const ms = this.meses().slice(-this.range());
    return { cups: ms.reduce((a, m) => a + m.cups, 0), kwh: ms.reduce((a, m) => a + m.kwh, 0), best: ms.reduce((a, m) => (m.cups > a.cups ? m : a), ms[0]) };
  });

  readonly tarifas = computed(() => {
    const acc = new Map<string, { cups: number; kwh: number }>();
    for (const r of this.rows()) {
      const t = r.Tarifa ? (r.Tarifa.toUpperCase().startsWith('R') ? 'Gas (RL)' : r.Tarifa.replace('VE', '')) : 'Sin tarifa';
      const a = acc.get(t) ?? { cups: 0, kwh: 0 }; a.cups += this.cupsOf(r); a.kwh += r.ConsumoTotal || 0; acc.set(t, a);
    }
    let list = [...acc.entries()].map(([k, a]) => ({ k, ...a })).sort((a, b) => b.cups - a.cups);
    if (list.length > 6) { const rest = list.slice(5); list = [...list.slice(0, 5), { k: 'Otras', cups: rest.reduce((s, x) => s + x.cups, 0), kwh: rest.reduce((s, x) => s + x.kwh, 0) }]; }
    const tc = Math.max(1, this.totals().cups), tk = Math.max(1, this.totals().kwh);
    return list.map((x, i) => ({ ...x, color: TARIFA_COL[i % TARIFA_COL.length], pc: (x.cups / tc) * 100, pk: (x.kwh / tk) * 100 }));
  });

  readonly atencion = computed(() => {
    const d = this.rows();
    const cad = d.filter(r => r.EstadoFirma === 'expirado' || r.EstadoFirma === 'cancelado').length;
    const pend = d.filter(r => r.EstadoFirma === 'pendiente' || ((r.EstadoResumen ?? '').toUpperCase() === 'PARA_FIRMA' && !r.EstadoFirma)).length;
    const tram = d.filter(r => (r.EstadoResumen ?? '').toUpperCase() === 'PARA_TRAMITAR').length;
    const inc = this.inc()?.length ?? 0;
    const tot = Math.max(1, inc + cad + pend + tram);
    return { inc, cad, pend, tram, parts: [
      { l: 'Incidencias', n: inc, c: RED }, { l: 'Firmas caducadas', n: cad, c: '#F2A93B' },
      { l: 'Por firmar', n: pend, c: VIOLET }, { l: 'Para tramitar', n: tram, c: BLUE },
    ].map(p => ({ ...p, w: (p.n / tot) * 100 })) };
  });

  // ── Formato ──────────────────────────────────────────────────────────────
  fmt(n: number): string { return nf.format(Math.round(n)); }
  gwh(kwh: number): string { return kwh >= 1e7 ? `${nf1.format(kwh / 1e6)} GWh` : `${nf.format(Math.round(kwh / 1000))} MWh`; }
  gwhN(kwh: number): string { return nf1.format(kwh / 1e6); }
  pct(n: number): string { return `${nf1.format(n)} %`; }
  delta(n: number | null): string { return n == null ? '—' : `${pctS.format(n)} %`; }

  // ── Gráficas ─────────────────────────────────────────────────────────────
  private draw(): void {
    const C = this.lib?.Chart; if (!C) return;
    this.charts.forEach(c => c.destroy()); this.charts = [];
    C.defaults.font.family = "'Space Grotesk', system-ui, sans-serif";
    C.defaults.color = '#7B8796';
    const ms = this.meses();
    const make = (el: ElementRef<HTMLCanvasElement> | undefined, cfg: ChartConfiguration) => { if (el) this.charts.push(new C(el.nativeElement, cfg)); };

    // Minigráficos de las tarjetas
    const spark = (el: ElementRef<HTMLCanvasElement> | undefined, data: number[], color: string, fmt: (v: number) => string) =>
      make(el, {
        type: 'line',
        data: { labels: ms.map(m => m.long), datasets: [{ data, borderColor: color, borderWidth: 1.6, tension: 0.35, pointRadius: 0, pointHoverRadius: 3.5, pointHoverBackgroundColor: color, pointHoverBorderColor: '#fff', pointHoverBorderWidth: 2, fill: true, backgroundColor: (ctx: { chart: Chart }) => this.grad(ctx.chart, color, 0.18) }] },
        options: { responsive: true, maintainAspectRatio: false, animation: { duration: 900 }, interaction: { mode: 'index', intersect: false },
          layout: { padding: { top: 4, bottom: 2 } },
          scales: { x: { display: false }, y: { display: false, grace: '8%' } },
          plugins: { legend: { display: false }, tooltip: { ...this.tip(), callbacks: { title: (i) => i[0].label, label: (i) => fmt(i.parsed.y ?? 0) } } } },
      });
    spark(this.cvS0(), ms.map(m => m.cumC), BLUE, v => `${this.fmt(v)} CUPS`);
    spark(this.cvS1(), ms.map(m => m.cumK), GREEN, v => this.gwh(v));
    spark(this.cvS2(), ms.map(m => (m.cups ? m.kwh / m.cups : 0)), VIOLET, v => `${this.fmt(v)} kWh por CUPS`);

    const xs = ms.slice(-this.range());
    const grid = { color: 'rgba(15,27,43,.06)', drawTicks: false };
    const axisFont = { size: 11.5 };

    // Evolución de las altas: CUPS (izq.) y consumo (dcha.)
    make(this.cvEvo(), {
      type: 'line',
      data: { labels: xs.map(m => m.label), datasets: [
        { label: 'CUPS', data: xs.map(m => m.cups), yAxisID: 'y', borderColor: BLUE, borderWidth: 2.4, tension: 0.4, fill: true, backgroundColor: (ctx: { chart: Chart }) => this.grad(ctx.chart, BLUE, 0.22), pointRadius: 0, pointHoverRadius: 5, pointHoverBackgroundColor: BLUE, pointHoverBorderColor: '#fff', pointHoverBorderWidth: 2.5 },
        { label: 'Consumo', data: xs.map(m => m.kwh / 1e6), yAxisID: 'y1', borderColor: GREEN, borderWidth: 2.4, tension: 0.4, borderDash: [], fill: true, backgroundColor: (ctx: { chart: Chart }) => this.grad(ctx.chart, GREEN, 0.14), pointRadius: 0, pointHoverRadius: 5, pointHoverBackgroundColor: GREEN, pointHoverBorderColor: '#fff', pointHoverBorderWidth: 2.5 },
      ] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 1000, easing: 'easeOutQuart' },
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { font: axisFont, padding: 8, callback: (_v, i) => this.cap(xs[i].label) } },
          y: { position: 'left', beginAtZero: true, grid, border: { display: false }, ticks: { font: axisFont, padding: 10, maxTicksLimit: 5, callback: v => this.fmt(+v) }, title: { display: true, text: 'CUPS', font: { size: 11, weight: 600 }, color: BLUE } },
          y1: { position: 'right', beginAtZero: true, grid: { display: false }, border: { display: false }, ticks: { font: axisFont, padding: 10, maxTicksLimit: 5, callback: v => `${nf1.format(+v)}` }, title: { display: true, text: 'GWh', font: { size: 11, weight: 600 }, color: GREEN } },
        },
        plugins: { legend: { display: false }, tooltip: { ...this.tip(), callbacks: {
          title: (i) => this.cap(xs[i[0].dataIndex].long),
          label: (i) => i.datasetIndex === 0 ? `  ${this.fmt(i.parsed.y ?? 0)} CUPS` : `  ${nf1.format(i.parsed.y ?? 0)} GWh de consumo`,
        } } },
      },
      plugins: [this.crosshair()],
    });

    // Altas por mes: CUPS apilados por estado + consumo en línea
    const grupos: Grupo[] = ['activo', 'curso', 'fin', 'rech'];
    make(this.cvAltas(), {
      type: 'bar',
      data: { labels: ms.map(m => m.label), datasets: [
        ...grupos.map((g, gi) => ({ type: 'bar' as const, label: GRUPO_LBL[g], data: ms.map(m => m[g]), backgroundColor: GRUPO_COL[g], stack: 'c', yAxisID: 'y', borderRadius: gi === grupos.length - 1 ? { topLeft: 6, topRight: 6 } : 0, borderSkipped: false, barPercentage: 0.78, categoryPercentage: 0.82, order: 2 })),
        { type: 'line' as const, label: 'Consumo (GWh)', data: ms.map(m => m.kwh / 1e6), yAxisID: 'y1', borderColor: '#0F1B2B', borderWidth: 1.8, tension: 0.35, pointRadius: 3, pointBackgroundColor: '#fff', pointBorderColor: '#0F1B2B', pointBorderWidth: 1.6, pointHoverRadius: 5, order: 1 },
      ] } as ChartConfiguration['data'],
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 900 },
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { stacked: true, grid: { display: false }, border: { display: false }, ticks: { font: axisFont, padding: 6, callback: (_v, i) => this.cap(ms[i].label) } },
          y: { stacked: true, beginAtZero: true, grid, border: { display: false }, ticks: { font: axisFont, padding: 8, maxTicksLimit: 5, callback: v => this.fmt(+v) } },
          y1: { position: 'right', beginAtZero: true, grid: { display: false }, border: { display: false }, ticks: { font: axisFont, padding: 8, maxTicksLimit: 5, callback: v => nf1.format(+v) } },
        },
        plugins: {
          legend: { position: 'bottom', align: 'start', labels: { usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 9, boxHeight: 9, padding: 16, font: { size: 12 }, color: '#4A5565' } },
          tooltip: { ...this.tip(), itemSort: (a, b) => a.datasetIndex - b.datasetIndex, callbacks: {
            title: (i) => this.cap(ms[i[0].dataIndex].long),
            label: (i) => i.dataset.type === 'line' ? `  Consumo: ${nf1.format(i.parsed.y ?? 0)} GWh` : `  ${i.dataset.label}: ${this.fmt(i.parsed.y ?? 0)}`,
            footer: (i) => `Total: ${this.fmt(ms[i[0].dataIndex].cups)} CUPS`,
          } },
        },
      },
    });

    // Reparto por tarifa en dos anillos
    const ts = this.tarifas();
    const ring = (el: ElementRef<HTMLCanvasElement> | undefined, data: number[], fmt: (i: number) => string) => make(el, ({
      type: 'doughnut',
      data: { labels: ts.map(t => t.k), datasets: [{ data, backgroundColor: ts.map(t => t.color), borderColor: '#fff', borderWidth: 3, hoverOffset: 6, borderRadius: 4 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '74%', animation: { duration: 1000 }, layout: { padding: 6 },
        plugins: { legend: { display: false }, tooltip: { ...this.tip(), callbacks: { label: (i: { dataIndex: number }) => `  ${fmt(i.dataIndex)}` } } } },
    } as ChartConfiguration<'doughnut'>) as unknown as ChartConfiguration);
    ring(this.cvTarC(), ts.map(t => t.cups), i => `${this.fmt(ts[i].cups)} CUPS · ${this.pct(ts[i].pc)}`);
    ring(this.cvTarK(), ts.map(t => t.kwh), i => `${this.gwh(ts[i].kwh)} · ${this.pct(ts[i].pk)}`);
  }

  private cap(s: string): string { return s.charAt(0).toUpperCase() + s.slice(1); }

  private grad(chart: Chart, hex: string, a: number): CanvasGradient | string {
    const { ctx, chartArea } = chart; if (!chartArea) return 'transparent';
    const g = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
    const r = parseInt(hex.slice(1, 3), 16), gg = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    g.addColorStop(0, `rgba(${r},${gg},${b},${a})`); g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    return g;
  }

  private tip() {
    return {
      backgroundColor: '#0F1B2B', titleColor: '#fff', bodyColor: '#D5DEE9', footerColor: '#9DB0C6',
      titleFont: { size: 12.5, weight: 600 as const }, bodyFont: { size: 12 }, footerFont: { size: 11.5, weight: 500 as const },
      padding: { x: 12, y: 10 }, cornerRadius: 10, boxPadding: 5, usePointStyle: true, caretSize: 0, displayColors: true,
      borderColor: 'rgba(255,255,255,.08)', borderWidth: 1,
    } as Record<string, unknown>;
  }

  /** Línea vertical que sigue al cursor. */
  private crosshair(): Plugin {
    return {
      id: 'pvCross',
      afterDatasetsDraw(chart) {
        const a = chart.tooltip?.getActiveElements?.() ?? [];
        if (!a.length) return;
        const x = a[0].element.x, { top, bottom } = chart.chartArea, ctx = chart.ctx;
        ctx.save(); ctx.beginPath(); ctx.setLineDash([4, 4]); ctx.moveTo(x, top); ctx.lineTo(x, bottom);
        ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(15,27,43,.25)'; ctx.stroke(); ctx.restore();
      },
    };
  }
}
