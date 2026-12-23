import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, PLATFORM_ID, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Chart } from 'chart.js';
import { NocheToneService } from '../../../../../../layout/noche-tone.service';

export interface SipsSerie { label: string; values: number[]; }
/** Colores de los periodos en grises, como las gráficas del Panel (21-12-2026): P1 el más marcado. */
export const SIPS_PAL = {
  dark:  { per: ['#EDEDED', '#A1A1AA', '#6E6E73', '#4A4A4F', '#34343A', '#26262A'], bg: '#0A0A0B', tip: 'rgba(24,24,27,.96)', tipT: '#EDEDED', mute: '#6E6E73', grid: 'rgba(255,255,255,.06)', label: '#EDEDED', line: '#A1A1AA', fill: 'rgba(255,255,255,.10)' },
  light: { per: ['#18181B', '#71717A', '#B4B4BB', '#D4D4D8', '#A1A1AA', '#E4E4E7'], bg: '#FFFFFF', tip: 'rgba(24,24,27,.96)', tipT: '#FFFFFF', mute: '#A1A1AA', grid: 'rgba(0,0,0,.06)', label: '#0A0A0B', line: '#52525B', fill: 'rgba(0,0,0,.07)' },
};
/** Compatibilidad: colores en modo negro. */
export const SIPS_COLORS = SIPS_PAL.dark.per;
const F = "'Geist', 'Inter', system-ui, sans-serif";
const nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
const nf2 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });

/**
 * Gráficas de Consulta SIPS con Chart.js (16-12-2026), sin ejes recargados y con cifras al pasar el ratón.
 * kind: 'mes' barras apiladas por periodo, 'linea' consumo total por mes, 'donut' reparto por periodo, 'potencia' barras por periodo.
 */
@Component({
  selector: 'app-sips-chart',
  standalone: true,
  template: `<div class="sc"><canvas #cv></canvas></div>`,
  styles: [`:host { display: block; } .sc { position: relative; height: 100%; min-height: 180px; } canvas { max-width: 100%; }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SipsChartComponent implements OnDestroy {
  readonly kind = input<'mes' | 'linea' | 'donut' | 'potencia'>('mes');
  readonly labels = input<string[]>([]);
  readonly series = input<SipsSerie[]>([]);
  readonly unit = input('kWh');
  private readonly cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private readonly platformId = inject(PLATFORM_ID);
  private lib: typeof import('chart.js') | null = null;
  private chart: Chart | null = null;
  private readonly ready = signal(false);
  private readonly tone = inject(NocheToneService).tone;

  constructor() {
    afterNextRender(async () => {
      if (!isPlatformBrowser(this.platformId)) return;
      const m = await import('chart.js'); m.Chart.register(...m.registerables);
      this.lib = m; this.ready.set(true);
    });
    effect(() => { const k = this.kind(), l = this.labels(), s = this.series(), u = this.unit(); this.tone(); if (this.ready()) this.draw(k, l, s, u); });
  }
  ngOnDestroy(): void { this.chart?.destroy(); }

  private draw(kind: string, labels: string[], series: SipsSerie[], unit: string): void {
    const el = this.cv()?.nativeElement; if (!el || !this.lib) return;
    this.chart?.destroy();
    const P = SIPS_PAL[this.tone()], C = P.per;
    const fmt = (v: number) => `${unit === 'kW' ? nf2.format(v) : nf.format(Math.round(v))} ${unit}`;
    const tooltip = {
      backgroundColor: P.tip, titleColor: P.tipT, bodyColor: P.tipT, titleFont: { family: F, weight: 600 as const, size: 12 }, bodyFont: { family: F, size: 12 },
      padding: 10, cornerRadius: 10, boxPadding: 4, usePointStyle: true,
      callbacks: { label: (c: { dataset: { label?: string }; raw: unknown }) => ` ${c.dataset.label ? c.dataset.label + ': ' : ''}${fmt(Number(c.raw))}` },
    };
    const tick = { font: { family: F, size: 11.5 }, color: P.mute };
    const grid = { color: P.grid, drawTicks: false };

    if (kind === 'donut') {
      const s = series[0];
      this.chart = new this.lib.Chart(el, {
        type: 'doughnut',
        data: { labels, datasets: [{ data: s?.values ?? [], backgroundColor: C, borderWidth: 3, borderColor: P.bg, hoverOffset: 4, borderRadius: 4 }] },
        options: { responsive: true, maintainAspectRatio: false, cutout: '74%', plugins: { legend: { display: false }, tooltip: { ...tooltip, callbacks: { label: (c) => ` ${c.label}: ${fmt(Number(c.raw))}` } } } },
      });
      return;
    }
    if (kind === 'potencia') {
      const s = series[0];
      this.chart = new this.lib.Chart(el, {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Potencia', data: s?.values ?? [], backgroundColor: C, borderRadius: 999, borderSkipped: false, barThickness: 14 }] },
        options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip },
          scales: { x: { display: false, beginAtZero: true }, y: { grid: { display: false }, border: { display: false }, ticks: { ...tick, color: P.label, font: { family: F, size: 12, weight: 600 } } } } },
      });
      return;
    }
    if (kind === 'linea') {
      const tot = labels.map((_, i) => series.reduce((a, s) => a + (s.values[i] ?? 0), 0));
      this.chart = new this.lib.Chart(el, {
        type: 'line',
        data: { labels, datasets: [{ label: 'Consumo', data: tot, borderColor: P.line, borderWidth: 1.6, tension: 0.35, pointRadius: 0, pointHoverRadius: 4, pointBackgroundColor: P.label, fill: true,
          backgroundColor: (ctx) => { const { chart } = ctx; const a = chart.chartArea; if (!a) return P.fill; const g = chart.ctx.createLinearGradient(0, a.top, 0, a.bottom); g.addColorStop(0, P.fill); g.addColorStop(1, 'rgba(0,0,0,0)'); return g; } }] },
        options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
          plugins: { legend: { display: false }, tooltip },
          scales: { x: { grid: { display: false }, border: { display: false }, ticks: tick }, y: { display: false, beginAtZero: true } } },
      });
      return;
    }
    this.chart = new this.lib.Chart(el, {
      type: 'bar',
      data: { labels, datasets: series.map((s, i) => ({ label: s.label, data: s.values, backgroundColor: C[i], borderRadius: 3, borderSkipped: false, maxBarThickness: 22, stack: 'e' })) },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false }, tooltip },
        scales: { x: { stacked: true, grid: { display: false }, border: { display: false }, ticks: tick },
          y: { stacked: true, beginAtZero: true, grid, border: { display: false }, ticks: { ...tick, maxTicksLimit: 5, padding: 8, callback: (v) => nf.format(Number(v)) } } } },
    });
  }
}
