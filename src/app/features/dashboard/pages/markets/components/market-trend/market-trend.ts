import { afterNextRender, ChangeDetectionStrategy, Component, effect, ElementRef, inject, input, OnDestroy, PLATFORM_ID, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Chart as ChartT } from 'chart.js';

const nf = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Gráfica de mercado con el lenguaje del Panel de control: línea fina azul con fondo suave,
 * sin ejes ni rejilla (las cifras salen al pasar el ratón), o barras grises con la última en azul.
 */
@Component({
  selector: 'app-market-trend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="mt"><canvas #cv></canvas></div>`,
  styles: [':host{display:block} .mt{position:relative;height:100%;min-height:120px}'],
})
export class MarketTrendComponent implements OnDestroy {
  readonly labels = input.required<string[]>();
  readonly values = input.required<number[]>();
  readonly kind = input<'line' | 'bar'>('line');
  readonly unit = input('');
  readonly avg = input<number | null>(null);

  private readonly cv = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private chart: { destroy(): void } | null = null;
  private lib: typeof import('chart.js') | null = null;

  constructor() {
    afterNextRender(async () => {
      if (!this.browser) return;
      const m = await import('chart.js');
      m.Chart.register(...m.registerables);
      this.lib = m; this.draw();
    });
    effect(() => { this.labels(); this.values(); this.kind(); this.avg(); if (this.lib) this.draw(); });
  }

  private draw(): void {
    const Chart = this.lib!.Chart as unknown as typeof ChartT;
    this.chart?.destroy();
    const el = this.cv().nativeElement;
    const bar = this.kind() === 'bar';
    const vals = this.values();
    const u = this.unit();
    const avg = this.avg();
    const ds: any[] = [];
    if (bar) {
      ds.push({ data: vals, backgroundColor: vals.map((_, i) => (i === vals.length - 1 ? '#0872AD' : '#DADADA')), hoverBackgroundColor: '#111111', borderRadius: 6, borderSkipped: false, barPercentage: .72, categoryPercentage: .9 });
    } else {
      ds.push({
        data: vals, borderColor: '#0872AD', borderWidth: 2, tension: .35, pointRadius: 0, pointHoverRadius: 4,
        pointHoverBackgroundColor: '#0872AD', pointHoverBorderColor: '#fff', pointHoverBorderWidth: 2, fill: 'origin',
        backgroundColor: (c: { chart: { ctx: CanvasRenderingContext2D; chartArea?: { top: number; bottom: number } } }) => {
          const a = c.chart.chartArea; if (!a) return 'rgba(8,114,173,.08)';
          const g = c.chart.ctx.createLinearGradient(0, a.top, 0, a.bottom);
          g.addColorStop(0, 'rgba(8,114,173,.16)'); g.addColorStop(1, 'rgba(8,114,173,0)'); return g;
        },
      });
      if (avg != null) ds.push({ data: vals.map(() => avg), borderColor: '#B5B5B5', borderWidth: 1, borderDash: [4, 4], pointRadius: 0, pointHoverRadius: 0, fill: false });
    }
    const min = Math.min(...vals), max = Math.max(...vals);
    this.chart = new Chart(el, {
      type: bar ? 'bar' : 'line',
      data: { labels: this.labels(), datasets: ds },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 6, bottom: 0 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#111111', padding: 10, cornerRadius: 8, displayColors: false,
            titleFont: { family: 'Space Grotesk', size: 12, weight: 600 }, bodyFont: { family: 'Space Grotesk', size: 13, weight: 600 },
            filter: (i: { datasetIndex: number }) => i.datasetIndex === 0,
            callbacks: { label: (c: { parsed: { y: number | null } }) => `${nf.format(c.parsed.y ?? 0)} ${u}` },
          },
        },
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { color: '#9A9A9A', font: { size: 11 }, maxRotation: 0, autoSkip: true, maxTicksLimit: bar ? 12 : 7 } },
          y: { display: false, beginAtZero: bar, suggestedMin: bar ? 0 : min - (max - min) * .25, suggestedMax: max + (max - min) * .1 },
        },
      },
    } as any);
  }

  ngOnDestroy(): void { this.chart?.destroy(); }
}
