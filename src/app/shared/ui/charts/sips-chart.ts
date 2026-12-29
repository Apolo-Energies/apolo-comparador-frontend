import { ChangeDetectionStrategy, Component, effect, input } from '@angular/core';
import { nfGroup } from '../../../core/helpers/format';
import { NcBase } from './noche-charts';

export interface SipsSerie { label: string; values: number[]; }

/**
 * Colores de la Consulta SIPS en grises (P1 el más marcado). Un canvas no lee variables CSS:
 * `per` se mantiene a la par de --sp-p1…--sp-p6 de sips-page.css.
 */
const PAL = {
  dark:  { per: ['#EDEDED', '#A1A1AA', '#6E6E73', '#4A4A4F', '#34343A', '#26262A'], gap: '#0A0A0B', tip: 'rgba(24,24,27,.96)', tipT: '#EDEDED', mute: '#6E6E73', grid: 'rgba(255,255,255,.06)' },
  light: { per: ['#18181B', '#71717A', '#B4B4BB', '#D4D4D8', '#A1A1AA', '#E4E4E7'], gap: '#FFFFFF', tip: 'rgba(24,24,27,.96)', tipT: '#FFFFFF', mute: '#A1A1AA', grid: 'rgba(0,0,0,.06)' },
};
const F = "'Geist', 'Inter', system-ui, sans-serif";
const nf = nfGroup;
/** Color de un periodo por su nombre (P1…P6), aunque falten periodos intermedios. */
const perColor = (per: string[], label: string) => per[Math.min(5, Math.max(0, Number(label.replace('P', '')) - 1))] ?? per[0];
const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Gráficas de la Consulta SIPS (Chart.js): 'mes' barras apiladas por mes y periodo, 'donut' reparto por periodo.
 * Se repintan al cambiar el tema (ThemeService). Carga, tema y destrucción: NcBase.
 */
@Component({
  selector: 'app-sips-chart',
  template: `<div class="sc"><canvas #cv role="img" [attr.aria-label]="label()"></canvas></div>`,
  styles: [`:host { display: block; } .sc { position: relative; height: 100%; min-height: 150px; } canvas { max-width: 100%; }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SipsChartComponent extends NcBase {
  readonly kind = input<'mes' | 'donut'>('mes');
  readonly labels = input<string[]>([]);
  readonly series = input<SipsSerie[]>([]);
  readonly unit = input('kWh');
  /** Texto alternativo del gráfico. */
  readonly label = input('');

  constructor() {
    super();
    effect(() => {
      const k = this.kind(), l = this.labels(), s = this.series(), u = this.unit(), t = this.tone();
      if (this.ready()) this.draw(k, l, s, u, t);
    });
  }

  private draw(kind: 'mes' | 'donut', labels: string[], series: SipsSerie[], unit: string, tone: 'dark' | 'light'): void {
    const el = this.cv()?.nativeElement;
    if (!el || !this.m) return;
    this.chart?.destroy();
    const P = PAL[tone];
    const fmt = (v: number) => `${nf.format(Math.round(v))} ${unit}`;
    const tooltip = {
      backgroundColor: P.tip, titleColor: P.tipT, bodyColor: P.tipT,
      titleFont: { family: F, weight: 600 as const, size: 12 }, bodyFont: { family: F, size: 12 },
      padding: 10, cornerRadius: 10, boxPadding: 4, usePointStyle: true,
    };
    const animation = { duration: reducedMotion() ? 0 : 500 };

    if (kind === 'donut') {
      this.chart = new this.m.Chart(el, {
        type: 'doughnut',
        data: { labels, datasets: [{ data: series[0]?.values ?? [], backgroundColor: labels.map(l => perColor(P.per, l)), borderWidth: 3, borderColor: P.gap, hoverOffset: 4, borderRadius: 4 }] },
        options: {
          responsive: true, maintainAspectRatio: false, cutout: '74%', animation,
          plugins: { legend: { display: false }, tooltip: { ...tooltip, callbacks: { label: c => ` ${c.label}: ${fmt(Number(c.raw))}` } } },
        },
      });
      return;
    }

    const tick = { font: { family: F, size: 11.5 }, color: P.mute };
    this.chart = new this.m.Chart(el, {
      type: 'bar',
      data: {
        labels,
        datasets: series.map(s => ({ label: s.label, data: s.values, backgroundColor: perColor(P.per, s.label), borderRadius: 3, borderSkipped: false, maxBarThickness: 22, stack: 'e' })),
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false }, tooltip: { ...tooltip, callbacks: { label: c => ` ${c.dataset.label}: ${fmt(Number(c.raw))}` } } },
        scales: {
          x: { stacked: true, grid: { display: false }, border: { display: false }, ticks: tick },
          y: { stacked: true, beginAtZero: true, grid: { color: P.grid, drawTicks: false }, border: { display: false }, ticks: { ...tick, maxTicksLimit: 5, padding: 8, callback: v => nf.format(Number(v)) } },
        },
      },
    });
  }
}
