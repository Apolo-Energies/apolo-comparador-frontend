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
const BLUE = '#111111';
const GREEN = '#8A8A8A';
const VIOLET = '#5A5A5A';
const RED = '#3A3A3A';
const GRUPO_COL = { activo: '#8A8A8A', curso: '#111111', fin: '#C3CAD4', rech: '#EF8B7F' } as const;
const GRUPO_LBL = { activo: 'Activos', curso: 'En curso', fin: 'Bajas y finalizados', rech: 'Rechazados' } as const;
type Grupo = keyof typeof GRUPO_COL;
const GRUPO_DE: Record<string, Grupo> = {
  PREVIO: 'curso', PARA_ESTUDIO: 'curso', PARA_FIRMA: 'curso', PARA_TRAMITAR: 'curso', CONFIRMADO: 'curso', VALIDO: 'curso',
  ACTIVO: 'activo', FINALIZADO: 'fin', BAJA: 'fin', KO: 'rech', DESESTIMADO: 'rech', ANULADO: 'rech',
};
const TARIFA_COL = ['#111111', '#8A8A8A', '#5A5A5A', '#F2A93B', '#20B5C9', '#C3CAD4'];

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
  /** Lenguaje visual: 5 claro, 6 oscuro, 7 editorial, 8 bento. */
  readonly look = input<string>('5');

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
      this.meses(); this.tarifas(); this.range(); this.look();
      this.cvEvo(); this.cvAltas(); this.cvTarC(); this.cvTarK(); this.cvS0(); this.cvS1(); this.cvS2();
      queueMicrotask(() => this.draw());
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
    const l = this.look();
    if (l === '5') { this.drawClaro(); return; }
    this.drawAlt(l);
  }

  /** Versiones 6 (oscuro), 7 (editorial) y 8 (bento): mismas cifras, otro lenguaje. */
  private drawAlt(l: string): void {
    const C = this.lib?.Chart; if (!C) return;
    this.charts.forEach(c => c.destroy()); this.charts = [];
    const dark = l === '6', ed = l === '7';
    const T = dark
      ? { ink: '#E8EEF7', mut: '#7F90A8', grid: 'rgba(255,255,255,.06)', a: '#38BDF8', b: '#A3E635', c: '#A78BFA', d: '#FB7185', e: '#FBBF24', f: '#2DD4BF', bg: '#0E1626' }
      : ed
        ? { ink: '#111111', mut: '#8A8A8A', grid: 'rgba(0,0,0,.07)', a: '#111111', b: '#FF5A1F', c: '#9A9A9A', d: '#C9C9C9', e: '#5E5E5E', f: '#E3E3E3', bg: '#FFFFFF' }
        : { ink: '#1B2432', mut: '#7A8699', grid: 'rgba(27,36,50,.06)', a: '#4F7CFF', b: '#2BB673', c: '#9B7BFF', d: '#FF8A65', e: '#FFC542', f: '#5CC8E0', bg: '#FFFFFF' };
    C.defaults.font.family = "'Space Grotesk', system-ui, sans-serif";
    C.defaults.color = T.mut;
    const ms = this.meses(), xs = ms.slice(-this.range()), ts = this.tarifas();
    const pal = [T.a, T.b, T.c, T.e, T.f, T.d];
    const make = (el: ElementRef<HTMLCanvasElement> | undefined, cfg: ChartConfiguration) => { if (el) this.charts.push(new C(el.nativeElement, cfg)); };
    const tip = { ...this.tip(), ...(dark ? { backgroundColor: '#1B2740', borderColor: 'rgba(255,255,255,.12)' } : ed ? { backgroundColor: '#111', cornerRadius: 0 } : {}) };
    const glow: Plugin = { id: 'pvGlow', beforeDatasetDraw(ch, a) { const ds = ch.data.datasets[a.index] as { borderColor?: string }; if ((ch.config as { type?: string }).type !== "line" || !dark) return; ch.ctx.save(); ch.ctx.shadowColor = (ds.borderColor as string) ?? '#fff'; ch.ctx.shadowBlur = 14; }, afterDatasetDraw(ch) { if ((ch.config as { type?: string }).type === "line" && dark) ch.ctx.restore(); } };
    const ax = { size: 11.5 };
    const gridY = { color: T.grid, drawTicks: false };

    // Minigráficos
    const spark = (el: ElementRef<HTMLCanvasElement> | undefined, data: number[], color: string, fmt: (v: number) => string, bars = false) => make(el, {
      type: bars ? 'bar' : 'line',
      data: { labels: ms.map(m => m.long), datasets: [bars
        ? { data, backgroundColor: data.map((_, i) => (i === data.length - 1 ? color : this.alpha(color, 0.35))), borderRadius: 3, barPercentage: 0.7 }
        : { data, borderColor: color, borderWidth: dark ? 2 : 1.6, tension: 0.4, pointRadius: 0, pointHoverRadius: 4, fill: true, backgroundColor: (ctx: { chart: Chart }) => this.grad(ctx.chart, color, dark ? 0.35 : 0.2) }] } as ChartConfiguration['data'],
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 900 }, interaction: { mode: 'index', intersect: false }, scales: { x: { display: false }, y: { display: false, beginAtZero: bars } },
        plugins: { legend: { display: false }, tooltip: { ...tip, callbacks: { title: (i: { label: string }[]) => this.cap(i[0].label), label: (i: { parsed: { y: number } }) => fmt(i.parsed.y ?? 0) } } } },
      plugins: [glow],
    } as ChartConfiguration);
    spark(this.cvS0(), ms.map(m => m.cumC), T.a, v => `${this.fmt(v)} CUPS`);
    spark(this.cvS1(), l === '8' ? ms.map(m => m.kwh / 1e6) : ms.map(m => m.cumK), T.b, v => (l === '8' ? `${nf1.format(v)} GWh dados de alta` : this.gwh(v)), l === '8');
    spark(this.cvS2(), ms.map(m => (m.cups ? m.kwh / m.cups : 0)), T.c, v => `${this.fmt(v)} kWh por CUPS`, l === '8');

    // Evolución
    const lastLabel: Plugin = { id: 'pvLast', afterDatasetsDraw(ch) {
      if (!ed) return; const ctx = ch.ctx; ctx.save();
      ch.data.datasets.forEach((ds, i) => { const meta = ch.getDatasetMeta(i); const p = meta.data[meta.data.length - 1]; if (!p) return; const v = ds.data[ds.data.length - 1] as number;
        ctx.fillStyle = (ds as { borderColor?: string }).borderColor ?? '#111'; ctx.font = "600 12px 'Space Grotesk'"; ctx.fillText(i === 0 ? `${nf.format(v)} CUPS` : `${nf1.format(v)} GWh`, p.x + 8, p.y + 4); });
      ctx.restore(); } };
    make(this.cvEvo(), {
      type: 'line',
      data: { labels: xs.map(m => m.label), datasets: [
        { label: 'CUPS', data: xs.map(m => m.cups), yAxisID: 'y', borderColor: T.a, borderWidth: ed ? 1.6 : 2.6, tension: ed ? 0 : 0.42, fill: !ed, backgroundColor: (ctx: { chart: Chart }) => this.grad(ctx.chart, T.a, dark ? 0.3 : 0.18), pointRadius: ed ? 2.5 : 0, pointBackgroundColor: T.a, pointHoverRadius: 6, pointHoverBorderColor: T.bg, pointHoverBorderWidth: 3 },
        { label: 'Consumo', data: xs.map(m => m.kwh / 1e6), yAxisID: 'y1', borderColor: T.b, borderWidth: ed ? 1.6 : 2.6, borderDash: ed ? [5, 4] : [], tension: ed ? 0 : 0.42, fill: !ed && l === '8', backgroundColor: (ctx: { chart: Chart }) => this.grad(ctx.chart, T.b, 0.14), pointRadius: ed ? 2.5 : 0, pointBackgroundColor: T.b, pointHoverRadius: 6, pointHoverBorderColor: T.bg, pointHoverBorderWidth: 3 },
      ] },
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 1100, easing: 'easeOutQuart' }, interaction: { mode: 'index', intersect: false },
        layout: { padding: { right: ed ? 70 : 0 } },
        scales: {
          x: { grid: { display: ed, color: T.grid, drawTicks: false }, border: { display: ed, color: T.ink }, ticks: { font: ax, padding: 8, callback: (_v: unknown, i: number) => this.cap(xs[i].label) } },
          y: { beginAtZero: true, grid: gridY, border: { display: false }, ticks: { font: ax, padding: 10, maxTicksLimit: 5, callback: (v: unknown) => this.fmt(+(v as number)) } },
          y1: { position: 'right', display: !ed, beginAtZero: true, grid: { display: false }, border: { display: false }, ticks: { font: ax, padding: 10, maxTicksLimit: 5, callback: (v: unknown) => `${nf1.format(+(v as number))} GWh` } },
        },
        plugins: { legend: { display: false }, tooltip: { ...tip, callbacks: {
          title: (i: { dataIndex: number }[]) => this.cap(xs[i[0].dataIndex].long),
          label: (i: { datasetIndex: number; parsed: { y: number } }) => (i.datasetIndex === 0 ? `  ${this.fmt(i.parsed.y ?? 0)} CUPS` : `  ${nf1.format(i.parsed.y ?? 0)} GWh de consumo`) } } } },
      plugins: [this.crosshair(), glow, lastLabel],
    } as ChartConfiguration);

    // Altas por mes
    const grupos: Grupo[] = ['activo', 'curso', 'fin', 'rech'];
    const gcol: Record<Grupo, string> = dark ? { activo: T.b, curso: T.a, fin: '#33415C', rech: T.d } : { activo: T.b, curso: T.a, fin: l === '8' ? '#DCE3EE' : '#D4D4D4', rech: T.d };
    make(this.cvAltas(), ed ? {
      type: 'bar',
      data: { labels: ms.map(m => m.label), datasets: [
        { label: 'CUPS', data: ms.map(m => m.cups), backgroundColor: T.a, yAxisID: 'y', barThickness: 7, borderRadius: 0 },
        { label: 'Consumo (GWh)', data: ms.map(m => m.kwh / 1e6), backgroundColor: T.b, yAxisID: 'y1', barThickness: 7, borderRadius: 0 },
      ] },
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 900 }, interaction: { mode: 'index', intersect: false },
        scales: { x: { grid: { display: false }, border: { color: T.ink }, ticks: { font: ax, callback: (_v: unknown, i: number) => this.cap(ms[i].label) } },
          y: { beginAtZero: true, grid: gridY, border: { display: false }, ticks: { font: ax, maxTicksLimit: 5, callback: (v: unknown) => this.fmt(+(v as number)) } },
          y1: { position: 'right', beginAtZero: true, grid: { display: false }, border: { display: false }, ticks: { font: ax, maxTicksLimit: 5, callback: (v: unknown) => nf1.format(+(v as number)) } } },
        plugins: { legend: { position: 'top', align: 'end', labels: { boxWidth: 10, boxHeight: 10, font: { size: 12 }, color: T.ink } }, tooltip: { ...tip, callbacks: { title: (i: { dataIndex: number }[]) => this.cap(ms[i[0].dataIndex].long) } } } },
    } as ChartConfiguration : {
      type: 'bar',
      data: { labels: ms.map(m => m.label), datasets: grupos.map((g, gi) => ({ label: GRUPO_LBL[g], data: ms.map(m => m[g]), backgroundColor: gcol[g], stack: 'c', borderRadius: gi === grupos.length - 1 ? { topLeft: 8, topRight: 8 } : 0, borderSkipped: false, barPercentage: l === '8' ? 0.86 : 0.7, categoryPercentage: 0.8 })) },
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 900 }, interaction: { mode: 'index', intersect: false },
        scales: { x: { stacked: true, grid: { display: false }, border: { display: false }, ticks: { font: ax, callback: (_v: unknown, i: number) => this.cap(ms[i].label) } },
          y: { stacked: true, beginAtZero: true, grid: gridY, border: { display: false }, ticks: { font: ax, maxTicksLimit: 5, callback: (v: unknown) => this.fmt(+(v as number)) } } },
        plugins: { legend: { position: 'bottom', align: 'start', labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, padding: 14, font: { size: 12 }, color: T.mut } },
          tooltip: { ...tip, callbacks: { title: (i: { dataIndex: number }[]) => this.cap(ms[i[0].dataIndex].long), footer: (i: { dataIndex: number }[]) => `Total: ${this.fmt(ms[i[0].dataIndex].cups)} CUPS · ${this.gwh(ms[i[0].dataIndex].kwh)}` } } } },
    } as ChartConfiguration);

    // Tarifas
    if (ed) {
      make(this.cvTarC(), {
        type: 'bar',
        data: { labels: ['CUPS', 'Consumo'], datasets: ts.map((t, i) => ({ label: t.k, data: [t.pc, t.pk], backgroundColor: pal[i % pal.length], barThickness: 30, borderColor: '#fff', borderWidth: { right: 2 } as unknown as number })) },
        options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: { duration: 900 },
          scales: { x: { stacked: true, max: 100, grid: { display: false }, border: { display: false }, ticks: { display: false } }, y: { stacked: true, grid: { display: false }, border: { display: false }, ticks: { font: { size: 13, weight: 600 }, color: T.ink } } },
          plugins: { legend: { display: false }, tooltip: { ...tip, callbacks: { label: (i: { dataset: { label?: string }; parsed: { x: number } }) => `  ${i.dataset.label}: ${this.pct(i.parsed.x)}` } } } },
        plugins: [{ id: 'pvIn', afterDatasetsDraw(ch) { const ctx = ch.ctx; ctx.save(); ctx.font = "600 11px 'Space Grotesk'"; ctx.textBaseline = 'middle';
          ch.data.datasets.forEach((ds, i) => ch.getDatasetMeta(i).data.forEach((b, j) => { const v = ds.data[j] as number; const el = b as unknown as { x: number; y: number; base: number }; if (v < 7) return; ctx.fillStyle = i === 0 || i === 1 ? '#fff' : '#111'; ctx.fillText(`${ds.label} ${nf.format(Math.round(v))} %`, el.base + 6, el.y); }));
          ctx.restore(); } }],
      } as ChartConfiguration);
    } else {
      const ring = (el: ElementRef<HTMLCanvasElement> | undefined, data: number[], fmt: (i: number) => string) => make(el, ({
        type: dark ? 'polarArea' : 'doughnut',
        data: { labels: ts.map(t => t.k), datasets: [{ data: dark ? data.map(v => Math.sqrt(v)) : data, backgroundColor: ts.map((_, i) => (dark ? this.alpha(pal[i % pal.length], 0.75) : pal[i % pal.length])), borderColor: T.bg, borderWidth: 2, borderRadius: dark ? 0 : 10, spacing: dark ? 0 : 3 }] },
        options: { responsive: true, maintainAspectRatio: false, animation: { duration: 1000 }, ...(dark ? { scales: { r: { grid: { color: 'rgba(255,255,255,.07)' }, angleLines: { color: 'rgba(255,255,255,.07)' }, ticks: { display: false } } } } : { cutout: '68%', rotation: -90, circumference: 180 }),
          plugins: { legend: { display: false }, tooltip: { ...tip, callbacks: { label: (i: { dataIndex: number }) => `  ${fmt(i.dataIndex)}` } } } },
      }) as unknown as ChartConfiguration);
      ring(this.cvTarC(), ts.map(t => t.cups), i => `${this.fmt(ts[i].cups)} CUPS · ${this.pct(ts[i].pc)}`);
      ring(this.cvTarK(), ts.map(t => t.kwh), i => `${this.gwh(ts[i].kwh)} · ${this.pct(ts[i].pk)}`);
    }
  }

  readonly palAlt = computed(() => {
    const l = this.look();
    return l === '6' ? ['#38BDF8', '#A3E635', '#A78BFA', '#FBBF24', '#2DD4BF', '#FB7185'] : l === '7' ? ['#111111', '#FF5A1F', '#9A9A9A', '#5E5E5E', '#E3E3E3', '#C9C9C9'] : ['#4F7CFF', '#2BB673', '#9B7BFF', '#FFC542', '#5CC8E0', '#FF8A65'];
  });

  private alpha(hex: string, a: number): string {
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${a})`;
  }

  private drawClaro(): void {
    const C = this.lib?.Chart; if (!C) return;
    this.charts.forEach(c => c.destroy()); this.charts = [];
    C.defaults.font.family = "'Space Grotesk', system-ui, sans-serif";
    C.defaults.color = '#8A8A8A';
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
    const grid = { color: 'rgba(17,17,17,.06)', drawTicks: false };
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
        { type: 'line' as const, label: 'Consumo (GWh)', data: ms.map(m => m.kwh / 1e6), yAxisID: 'y1', borderColor: '#111111', borderWidth: 1.8, tension: 0.35, pointRadius: 3, pointBackgroundColor: '#fff', pointBorderColor: '#111111', pointBorderWidth: 1.6, pointHoverRadius: 5, order: 1 },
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
      backgroundColor: '#111111', titleColor: '#fff', bodyColor: '#D9D9D9', footerColor: '#9DB0C6',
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
        ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(17,17,17,.25)'; ctx.stroke(); ctx.restore();
      },
    };
  }
}
