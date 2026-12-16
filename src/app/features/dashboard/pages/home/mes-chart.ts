import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, PLATFORM_ID, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Chart, Plugin } from 'chart.js';
import type { EvoMes } from './evo-chart';

const B = '#0872AD', G = '#2BAE7E', R = '#E07A6A';
const F = "'Space Grotesk', sans-serif";
const nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
const nf1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

/** Altas por mes, sin ejes y con las cifras al pasar el ratón. 1 barras finas, 2 barra dentro de barra, 3 altas y bajas, 4 barras y consumo, 5 pastillas. */
@Component({
  selector: 'app-mes-chart',
  standalone: true,
  template: `<div class="mc"><canvas #cv></canvas></div>`,
  styles: [`:host { display: block; } .mc { position: relative; height: 100%; min-height: 240px; } canvas { max-width: 100%; }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MesChartComponent implements OnDestroy {
  readonly meses = input.required<EvoMes[]>();
  readonly variant = input<string>('1');
  private readonly cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private readonly platformId = inject(PLATFORM_ID);
  private lib: typeof import('chart.js') | null = null;
  private chart: Chart | null = null;
  private readonly ready = signal(false);

  constructor() {
    afterNextRender(async () => {
      if (!isPlatformBrowser(this.platformId)) return;
      const m = await import('chart.js'); m.Chart.register(...m.registerables);
      this.lib = m; this.ready.set(true);
    });
    effect(() => { const v = this.variant(); const ms = this.meses(); if (this.ready()) this.draw(ms, v); });
  }

  ngOnDestroy(): void { this.chart?.destroy(); }

  private draw(ms: EvoMes[], v: string): void {
    const el = this.cv()?.nativeElement; if (!el || !this.lib) return;
    this.chart?.destroy();
    const cups = ms.map(m => m.cups), kwh = ms.map(m => m.kwh / 1e6), bajas = ms.map(m => -(m.bajas ?? 0));
    const last = ms.length - 1;
    const tone = (c: string, soft = 0.35) => ms.map((_, i) => (i === last ? c : rgba(c, soft + 0.45)));
    const bar = { borderRadius: 6, borderSkipped: false as const, maxBarThickness: 14 };

    // Pista de fondo para la versión de pastillas.
    const track: Plugin = {
      id: 'mcTrack',
      beforeDatasetsDraw(chart) {
        if (v !== '5') return;
        const { ctx, chartArea } = chart, meta = chart.getDatasetMeta(0);
        ctx.save(); ctx.fillStyle = 'rgba(17,17,17,.045)';
        for (const p of meta.data) { const w = (p as unknown as { width: number }).width; ctx.beginPath(); ctx.roundRect(p.x - w / 2, chartArea.top, w, chartArea.bottom - chartArea.top, w / 2); ctx.fill(); }
        ctx.restore();
      },
    };
    // Línea del cero para altas y bajas.
    const zero: Plugin = {
      id: 'mcZero',
      beforeDatasetsDraw(chart) {
        if (v !== '3') return;
        const y = chart.scales['y'].getPixelForValue(0), { ctx, chartArea } = chart;
        ctx.save(); ctx.strokeStyle = 'rgba(17,17,17,.12)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(chartArea.left, y); ctx.lineTo(chartArea.right, y); ctx.stroke(); ctx.restore();
      },
    };

    let datasets: unknown[];
    let y1 = true;
    // Formas nuevas: c columnas, l piruletas, s apiladas por estado.
    const stems: Plugin = {
      id: 'mcStems',
      beforeDatasetsDraw(chart) {
        if (v !== 'l') return;
        const { ctx } = chart, meta = chart.getDatasetMeta(0), y0 = chart.scales['y'].getPixelForValue(0);
        ctx.save(); ctx.lineWidth = 2; ctx.lineCap = 'round';
        meta.data.forEach((p, i) => { ctx.strokeStyle = i === last ? B : rgba(B, 0.45); ctx.beginPath(); ctx.moveTo(p.x, y0); ctx.lineTo(p.x, p.y); ctx.stroke(); });
        ctx.restore();
      },
    };
    if (v === 'd') datasets = [
      { label: 'CUPS', data: cups, yAxisID: 'y', backgroundColor: tone(B, 0.05), hoverBackgroundColor: B, borderRadius: 3, borderSkipped: 'bottom', categoryPercentage: 0.78, barPercentage: 0.9 },
    ];
    else if (v === 'c') datasets = [
      { label: 'CUPS', data: cups, yAxisID: 'y', backgroundColor: tone(B), hoverBackgroundColor: B, borderRadius: 4, borderSkipped: 'bottom', barPercentage: 0.9, categoryPercentage: 0.62 },
      { label: 'Consumo', data: kwh, yAxisID: 'y1', backgroundColor: tone(G), hoverBackgroundColor: G, borderRadius: 4, borderSkipped: 'bottom', barPercentage: 0.9, categoryPercentage: 0.62 },
    ];
    else if (v === 'l') datasets = [
      { type: 'line', label: 'CUPS', data: cups, yAxisID: 'y', showLine: false, pointRadius: 5.5, pointBackgroundColor: ms.map((_, i) => (i === last ? B : '#fff')), pointBorderColor: B, pointBorderWidth: 2, pointHoverRadius: 7, pointHoverBackgroundColor: B, pointHoverBorderColor: '#fff', pointHoverBorderWidth: 2 },
    ];
    else if (v === 's') { y1 = false; datasets = [
      { label: 'Activas', data: ms.map(m => m.act ?? 0), yAxisID: 'y', backgroundColor: '#0872AD', stack: 'e', barPercentage: 0.62, borderRadius: 0 },
      { label: 'En curso', data: ms.map(m => m.curso ?? 0), yAxisID: 'y', backgroundColor: '#7DB5DA', stack: 'e', barPercentage: 0.62, borderRadius: 0 },
      { label: 'Bajas y rechazadas', data: ms.map(m => m.otro ?? 0), yAxisID: 'y', backgroundColor: '#D6E9F5', stack: 'e', barPercentage: 0.62, borderRadius: { topLeft: 4, topRight: 4 } },
    ]; }
    else if (v === '2') datasets = [
      { label: 'CUPS', data: cups, yAxisID: 'y', backgroundColor: tone(B, 0.05), hoverBackgroundColor: B, borderRadius: 8, borderSkipped: false, barPercentage: 0.7, categoryPercentage: 0.9, grouped: false, order: 2 },
      { label: 'Consumo', data: kwh, yAxisID: 'y1', backgroundColor: tone(G, 0.3), hoverBackgroundColor: G, borderRadius: 4, borderSkipped: false, barPercentage: 0.22, categoryPercentage: 0.9, grouped: false, order: 1 },
    ];
    else if (v === '3') { y1 = false; datasets = [
      { label: 'Altas', data: cups, yAxisID: 'y', backgroundColor: tone(B), hoverBackgroundColor: B, ...bar, maxBarThickness: 22, grouped: false },
      { label: 'Bajas', data: bajas, yAxisID: 'y', backgroundColor: tone(R), hoverBackgroundColor: R, ...bar, maxBarThickness: 22, grouped: false },
    ]; }
    else if (v === '4') datasets = [
      { type: 'line', label: 'Consumo', data: kwh, yAxisID: 'y1', borderColor: G, borderWidth: 1.75, cubicInterpolationMode: 'monotone', pointRadius: 3, pointBackgroundColor: '#fff', pointBorderColor: G, pointBorderWidth: 1.5, pointHoverRadius: 5, pointHoverBackgroundColor: G, pointHoverBorderColor: '#fff', order: 1 },
      { label: 'CUPS', data: cups, yAxisID: 'y', backgroundColor: tone(B, 0), hoverBackgroundColor: B, borderRadius: 8, borderSkipped: false, maxBarThickness: 26, order: 2 },
    ];
    else if (v === '5') datasets = [
      { label: 'CUPS', data: cups, yAxisID: 'y', backgroundColor: tone(B), hoverBackgroundColor: B, borderRadius: 20, borderSkipped: false, maxBarThickness: 18, barPercentage: 0.5 },
    ];
    else datasets = [
      { label: 'CUPS', data: cups, yAxisID: 'y', backgroundColor: tone(B), hoverBackgroundColor: B, ...bar, categoryPercentage: 0.55 },
      { label: 'Consumo', data: kwh, yAxisID: 'y1', backgroundColor: tone(G), hoverBackgroundColor: G, ...bar, categoryPercentage: 0.55 },
    ];
    if (v === '5') y1 = false;

    const hidden = { display: false, beginAtZero: true, grace: '8%' };
    this.chart = new this.lib.Chart(el, {
      type: 'bar',
      data: { labels: ms.map(m => cap(m.label)), datasets: datasets as never },
      options: {
        responsive: true, maintainAspectRatio: false,
        animation: { duration: 700, easing: 'easeOutCubic' },
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 6 } },
        scales: {
          x: { stacked: v === '3' || v === 's', grid: { display: false }, border: { display: false }, ticks: { color: '#9A9A9A', font: { family: F, size: 11 }, padding: 8, autoSkip: true, maxRotation: 0, ...(v === 'd' ? { maxTicksLimit: 8 } : {}) } },
          y: { ...hidden, stacked: v === '3' || v === 's', ...(v === '5' ? { max: Math.max(...cups) * 1.04 } : {}) },
          y1: { ...hidden, display: false, ...(y1 ? {} : {}) },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#111111', titleColor: '#fff', bodyColor: '#D9D9D9',
            titleFont: { family: F, size: 13, weight: 600 }, bodyFont: { family: F, size: 12.5 },
            padding: { x: 14, y: 12 }, cornerRadius: 12, caretSize: 0, boxPadding: 6, usePointStyle: true,
            callbacks: {
              title: i => `${cap(ms[i[0].dataIndex].label)} ${ms[i[0].dataIndex].year}`,
              label: i => {
                const l = i.dataset.label, n = i.parsed.y ?? 0;
                if (l === 'Consumo') return ` ${nf1.format(n)} GWh de consumo`;
                if (l === 'Bajas') return ` ${nf.format(-n)} CUPS de baja`;
                if (v === 's') return ` ${nf.format(n)} ${l!.toLowerCase()}`;
                return ` ${nf.format(n)} CUPS de alta`;
              },
              afterBody: i => (v === 'd' ? [` ${nf1.format(ms[i[0].dataIndex].kwh / 1e6)} GWh de consumo`] : v === 's' ? [` Total: ${nf.format(ms[i[0].dataIndex].cups)} CUPS · ${nf1.format(ms[i[0].dataIndex].kwh / 1e6)} GWh`] : v === 'l' ? [` ${nf1.format(ms[i[0].dataIndex].kwh / 1e6)} GWh de consumo`] : v === '5' ? [` ${nf1.format(ms[i[0].dataIndex].kwh / 1e6)} GWh de consumo`] : v === '3' ? [` Saldo: ${nf.format(ms[i[0].dataIndex].cups - (ms[i[0].dataIndex].bajas ?? 0))} CUPS`] : []),
              labelPointStyle: () => ({ pointStyle: 'circle', rotation: 0 }),
              labelColor: i => { const c = v === 's' ? (i.dataset.backgroundColor as string) : i.dataset.label === 'Consumo' ? G : i.dataset.label === 'Bajas' ? R : B; return { borderColor: c, backgroundColor: c, borderWidth: 0 }; },
            },
          },
        },
      },
      plugins: [track, zero, stems],
    });
  }
}
