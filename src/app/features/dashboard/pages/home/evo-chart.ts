import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, PLATFORM_ID, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Chart, Plugin } from 'chart.js';

export interface EvoMes { key: string; label: string; year: number; cups: number; kwh: number; bajas?: number; act?: number; curso?: number; otro?: number }

const BLUE = '#2F6FE0';
const GREEN = '#12A26A';
const nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
const nf1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Evolución de las altas: CUPS y consumo con dos ejes, curvas suaves, relleno degradado y guía al pasar el ratón. */
@Component({
  selector: 'app-evo-chart',
  standalone: true,
  template: `<div class="ec"><canvas #cv></canvas></div>`,
  styles: [`:host { display: block; } .ec { position: relative; height: 280px; }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EvoChartComponent implements OnDestroy {
  readonly meses = input.required<EvoMes[]>();
  /** 1 suave, 2 puntos, 3 neón, 4 escalonada, 5 barras y línea. */
  readonly variant = input<string>('1');
  /** Números y ejes: 1 discreto, 2 abreviado, 3 máximo y último, 4 eje integrado. */
  readonly axes = input<string>('1');
  private readonly cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private readonly platformId = inject(PLATFORM_ID);
  private lib: typeof import('chart.js') | null = null;
  private chart: Chart | null = null;
  private readonly ready = signal(false);

  constructor() {
    afterNextRender(async () => {
      if (!isPlatformBrowser(this.platformId)) return;
      const m = await import('chart.js');
      m.Chart.register(...m.registerables);
      this.lib = m; this.ready.set(true);
    });
    effect(() => { const v = this.variant(); const ax = this.axes(); if (this.ready()) this.draw(this.meses(), v, ax); });
  }

  ngOnDestroy(): void { this.chart?.destroy(); }

  /** Marca el mes con más altas y el último mes con su cifra. */
  private marks(ms: EvoMes[]): Plugin {
    const iMax = ms.reduce((b, m, i) => (m.cups > ms[b].cups ? i : b), 0), last = ms.length - 1;
    return {
      id: 'evoMarks',
      afterDatasetsDraw(chart) {
        const ctx = chart.ctx, meta = chart.getDatasetMeta(0), metaK = chart.getDatasetMeta(1);
        const tag = (x: number, y: number, txt: string, sub: string, color: string, up = true) => {
          ctx.save(); ctx.font = "600 12px 'Space Grotesk', sans-serif";
          const w = Math.max(ctx.measureText(txt).width, (ctx.font = "400 10.5px 'Space Grotesk', sans-serif", ctx.measureText(sub).width)) + 18;
          const h = 34, bx = Math.min(Math.max(x - w / 2, chart.chartArea.left), chart.chartArea.right - w), by = up ? y - h - 12 : y + 12;
          ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(15,27,43,.10)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.roundRect(bx, by, w, h, 8); ctx.fill(); ctx.stroke();
          ctx.fillStyle = color; ctx.font = "600 12px 'Space Grotesk', sans-serif"; ctx.fillText(txt, bx + 9, by + 15);
          ctx.fillStyle = '#8A94A3'; ctx.font = "400 10.5px 'Space Grotesk', sans-serif"; ctx.fillText(sub, bx + 9, by + 28);
          ctx.beginPath(); ctx.fillStyle = color; ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        };
        const pm = meta.data[iMax], pl = meta.data[last], pk = metaK.data[last];
        if (pm) tag(pm.x, pm.y, `${nf.format(ms[iMax].cups)} CUPS`, `Máximo · ${ms[iMax].label}`, '#4A74D9');
        if (pl && last !== iMax) tag(pl.x, pl.y, `${nf.format(ms[last].cups)} CUPS`, `${nf1.format(ms[last].kwh / 1e6)} GWh · ${ms[last].label}`, '#4A74D9', pl.y > chart.chartArea.top + 60);
        void pk;
      },
    };
  }

  private hgrad(chart: Chart, a: string, b: string, c: string): CanvasGradient | string {
    const { ctx, chartArea } = chart; if (!chartArea) return b;
    const g = ctx.createLinearGradient(chartArea.left, 0, chartArea.right, 0);
    g.addColorStop(0, a); g.addColorStop(0.55, b); g.addColorStop(1, c); return g;
  }

  private draw(ms: EvoMes[], v: string, ax = '1'): void {
    const C = this.lib?.Chart; const el = this.cv()?.nativeElement;
    if (!C || !el) return;
    this.chart?.destroy();
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    const grad = (chart: Chart, rgb: string, a: number) => {
      const { ctx, chartArea } = chart; if (!chartArea) return 'transparent';
      const g = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
      g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.7, `rgba(${rgb},${a * 0.25})`); g.addColorStop(1, `rgba(${rgb},0)`);
      return g;
    };
    const last = ms.length - 1;
    const point = (color: string) => ({
      pointRadius: ms.map((_, i) => (i === last ? 4.5 : 0)),
      pointBackgroundColor: '#fff', pointBorderColor: color, pointBorderWidth: 2.5,
      pointHoverRadius: 6, pointHoverBackgroundColor: color, pointHoverBorderColor: '#fff', pointHoverBorderWidth: 3,
    });

    // Guía vertical y halo bajo el punto activo
    const guide: Plugin = {
      id: 'evoGuide',
      beforeDatasetsDraw(chart) {
        const a = chart.tooltip?.getActiveElements?.() ?? []; if (!a.length) return;
        const x = a[0].element.x, { top, bottom } = chart.chartArea, ctx = chart.ctx;
        ctx.save();
        const g = ctx.createLinearGradient(0, top, 0, bottom);
        g.addColorStop(0, 'rgba(15,27,43,0)'); g.addColorStop(0.5, 'rgba(15,27,43,.18)'); g.addColorStop(1, 'rgba(15,27,43,0)');
        ctx.strokeStyle = g; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
        ctx.restore();
      },
    };
    // Sombra suave bajo cada línea
    const shadow: Plugin = {
      id: 'evoShadow',
      beforeDatasetDraw(chart, args) { const ctx = chart.ctx; ctx.save(); if (v === '2' || v === '5') return; const c = args.index === 0 ? BLUE : GREEN; ctx.shadowColor = v === '3' ? `${c}88` : `${c}55`; ctx.shadowBlur = v === '3' ? 18 : 10; ctx.shadowOffsetY = v === '3' ? 8 : 6; },
      afterDatasetDraw(chart) { chart.ctx.restore(); },
    };

    this.chart = new C(el, {
      type: 'line',
      data: {
        labels: ms.map(m => cap(m.label)),
        datasets: (() => {
          const cups = ms.map(m => m.cups), kwh = ms.map(m => m.kwh / 1e6);
          const SB = '#6C95F0', SG = '#4CC49A';
          const end = (c: string) => ({ pointRadius: ms.map((_, i) => (i === last ? 3.5 : 0)), pointBackgroundColor: c, pointBorderColor: '#fff', pointBorderWidth: 2, pointHoverRadius: 4.5, pointHoverBackgroundColor: c, pointHoverBorderColor: '#fff', pointHoverBorderWidth: 2 });
          const base = { borderWidth: 1.75, cubicInterpolationMode: 'monotone' as const, fill: false };
          if (v === '2') return [
            { ...base, label: 'CUPS', data: cups, yAxisID: 'y', borderColor: SB, fill: 'origin', backgroundColor: (c: { chart: Chart }) => grad(c.chart, '108,149,240', 0.09), ...end(SB) },
            { ...base, label: 'Consumo', data: kwh, yAxisID: 'y1', borderColor: SG, ...end(SG) },
            { ...base, label: 'Bajas', data: ms.map(m => m.bajas ?? 0), yAxisID: 'y', borderColor: '#E58A7B', borderDash: [4, 4], ...end('#E58A7B') },
          ];
          if (v === '3') return [
            { ...base, label: 'CUPS', data: cups, yAxisID: 'y', borderColor: '#3E5C8A', ...end('#3E5C8A') },
            { ...base, label: 'Consumo', data: kwh, yAxisID: 'y1', borderColor: '#A9BEDC', ...end('#A9BEDC') },
          ];
          if (v === '4') return [
            { ...base, borderWidth: 1.5, tension: 0, cubicInterpolationMode: 'default' as const, label: 'CUPS', data: cups, yAxisID: 'y', borderColor: SB, pointRadius: 2.5, pointBackgroundColor: SB, pointBorderWidth: 0, pointHoverRadius: 4.5, pointHoverBackgroundColor: SB, pointHoverBorderColor: '#fff', pointHoverBorderWidth: 2 },
            { ...base, borderWidth: 1.5, tension: 0, cubicInterpolationMode: 'default' as const, label: 'Consumo', data: kwh, yAxisID: 'y1', borderColor: SG, pointRadius: 2.5, pointBackgroundColor: SG, pointBorderWidth: 0, pointHoverRadius: 4.5, pointHoverBackgroundColor: SG, pointHoverBorderColor: '#fff', pointHoverBorderWidth: 2 },
          ];
          return [
            { ...base, label: 'CUPS', data: cups, yAxisID: 'y', borderColor: SB, ...end(SB) },
            { ...base, label: 'Consumo', data: kwh, yAxisID: 'y1', borderColor: SG, ...end(SG) },
          ];
        })() as never,
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        animation: { duration: 800, easing: 'easeOutCubic' },
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 10, right: 4, left: 0 } },
        scales: (() => {
          const F = "'Space Grotesk', sans-serif";
          const mut = '#B2BAC6';
          const ab = (n: number) => (n >= 1000 ? `${nf1.format(n / 1000).replace(',0', '')} mil` : nf.format(n));
          const x = { grid: { display: false }, border: { display: false }, ticks: { color: ax === '4' ? '#8A94A3' : mut, font: { family: F, size: ax === '4' ? 10.5 : 11, weight: ax === '4' ? 600 : 400 }, padding: 10, callback: (_v: unknown, i: number) => (ax === '4' ? ms[i].label.toUpperCase() : cap(ms[i].label)) } };
          const hidden = { display: false, beginAtZero: true, grace: '18%' };
          if (ax === '2') return {
            x,
            y: { beginAtZero: true, grace: '12%', border: { display: false }, grid: { color: 'rgba(15,27,43,.05)', drawTicks: false }, ticks: { color: mut, font: { family: F, size: 10.5 }, padding: 10, maxTicksLimit: 3, callback: (t: unknown) => ab(+(t as number)) } },
            y1: { position: 'right', beginAtZero: true, grace: '12%', border: { display: false }, grid: { display: false }, ticks: { color: mut, font: { family: F, size: 10.5 }, padding: 10, maxTicksLimit: 3, callback: (t: unknown) => `${nf.format(Math.round(+(t as number)))} GWh` } },
          };
          if (ax === '4') return {
            x,
            y: { beginAtZero: true, grace: '12%', border: { display: false, dash: [3, 4] }, grid: { color: 'rgba(15,27,43,.07)', drawTicks: false }, ticks: { mirror: true, z: 1, labelOffset: -8, padding: 0, color: mut, font: { family: F, size: 10.5 }, maxTicksLimit: 4, callback: (t: unknown) => (+(t as number) === 0 ? '' : `${ab(+(t as number))} CUPS`) } },
            y1: hidden,
          };
          return { x, y: hidden, y1: hidden };
        })() as never,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0F1B2B', titleColor: '#fff', bodyColor: '#D5DEE9',
            titleFont: { family: "'Space Grotesk', sans-serif", size: 13, weight: 600 }, bodyFont: { family: "'Space Grotesk', sans-serif", size: 12.5 },
            padding: { x: 14, y: 12 }, cornerRadius: 12, caretSize: 0, boxPadding: 6, usePointStyle: true,
            callbacks: {
              title: i => `${cap(ms[i[0].dataIndex].label)} ${ms[i[0].dataIndex].year}`,
              label: i => (i.datasetIndex === 0 ? ` ${nf.format(i.parsed.y ?? 0)} CUPS de alta` : i.datasetIndex === 2 ? ` ${nf.format(i.parsed.y ?? 0)} CUPS de baja` : ` ${nf1.format(i.parsed.y ?? 0)} GWh de consumo`),
              labelPointStyle: () => ({ pointStyle: 'circle', rotation: 0 }),
              labelColor: i => { const c = ['#6C95F0', '#4CC49A', '#E58A7B'][i.datasetIndex] ?? BLUE; return { borderColor: c, backgroundColor: c, borderWidth: 0 }; },
            },
          },
        },
      },
      plugins: [guide, ...(ax === '3' ? [this.marks(ms)] : [])],
    });
  }
}
