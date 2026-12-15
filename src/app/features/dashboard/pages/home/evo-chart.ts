import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, PLATFORM_ID, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Chart, Plugin } from 'chart.js';

export interface EvoMes { key: string; label: string; year: number; cups: number; kwh: number }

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
    effect(() => { const v = this.variant(); if (this.ready()) this.draw(this.meses(), v); });
  }

  ngOnDestroy(): void { this.chart?.destroy(); }

  private hgrad(chart: Chart, a: string, b: string, c: string): CanvasGradient | string {
    const { ctx, chartArea } = chart; if (!chartArea) return b;
    const g = ctx.createLinearGradient(chartArea.left, 0, chartArea.right, 0);
    g.addColorStop(0, a); g.addColorStop(0.55, b); g.addColorStop(1, c); return g;
  }

  private draw(ms: EvoMes[], v: string): void {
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
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { color: '#A0AAB8', font: { family: "'Space Grotesk', sans-serif", size: 11.5 }, padding: 12 } },
          y: { beginAtZero: true, grace: '12%', grid: { display: v === '4' || v === '3', color: 'rgba(15,27,43,.05)', drawTicks: false, tickBorderDash: [2, 4] }, border: { display: false, dash: [2, 4] }, ticks: { color: '#A0AAB8', font: { family: "'Space Grotesk', sans-serif", size: 11 }, padding: 12, maxTicksLimit: 4, callback: v => nf.format(+v) } },
          y1: { position: 'right', beginAtZero: true, grace: '12%', border: { display: false }, grid: { display: false }, ticks: { color: '#A0AAB8', font: { family: "'Space Grotesk', sans-serif", size: 11 }, padding: 12, maxTicksLimit: 4, callback: v => `${nf1.format(+v)} GWh` } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0F1B2B', titleColor: '#fff', bodyColor: '#D5DEE9',
            titleFont: { family: "'Space Grotesk', sans-serif", size: 13, weight: 600 }, bodyFont: { family: "'Space Grotesk', sans-serif", size: 12.5 },
            padding: { x: 14, y: 12 }, cornerRadius: 12, caretSize: 0, boxPadding: 6, usePointStyle: true,
            callbacks: {
              title: i => `${cap(ms[i[0].dataIndex].label)} ${ms[i[0].dataIndex].year}`,
              label: i => (i.datasetIndex === 0 ? ` ${nf.format(i.parsed.y ?? 0)} CUPS` : ` ${nf1.format(i.parsed.y ?? 0)} GWh de consumo`),
              labelPointStyle: () => ({ pointStyle: 'circle', rotation: 0 }),
              labelColor: i => { const c = i.datasetIndex === 0 ? BLUE : GREEN; return { borderColor: c, backgroundColor: c, borderWidth: 0 }; },
            },
          },
        },
      },
      plugins: [guide],
    });
  }
}
