import { afterNextRender, ChangeDetectionStrategy, Component, effect, ElementRef, inject, input, OnDestroy, PLATFORM_ID, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Chart as ChartT } from 'chart.js';

const nf = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

/**
 * Gráfica al estilo de las analíticas de un panel de administración: el periodo actual en línea
 * (o barras) azul y el periodo anterior en gris discontinuo, ejes discretos y tooltip oscuro.
 */
@Component({
  selector: 'app-admin-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="ac"><canvas #cv></canvas></div>`,
  styles: [':host{display:block} .ac{position:relative;height:100%;min-height:220px}'],
})
export class AdminChartComponent implements OnDestroy {
  readonly labels = input.required<string[]>();
  readonly cur = input.required<number[]>();
  readonly prev = input<number[] | null>(null);
  readonly kind = input<'line' | 'bar'>('line');
  readonly curLabel = input('Periodo actual');
  readonly prevLabel = input('Periodo anterior');
  readonly unit = input('');

  private readonly cv = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private chart: ChartT | null = null;
  private ready = false;

  constructor() {
    afterNextRender(async () => {
      if (!this.browser) return;
      const { Chart, registerables } = await import('chart.js');
      Chart.register(...registerables);
      this.ready = true;
      this.draw(Chart);
    });
    effect(() => { this.labels(); this.cur(); this.prev(); this.kind(); if (this.ready) import('chart.js').then(m => this.draw(m.Chart)); });
  }

  private draw(Chart: typeof ChartT): void {
    this.chart?.destroy();
    const bar = this.kind() === 'bar';
    const u = this.unit();
    const ds: any[] = [{
      label: this.curLabel(), data: this.cur(), borderColor: '#0872AD', backgroundColor: bar ? '#0872AD' : 'transparent',
      borderWidth: bar ? 0 : 2, pointRadius: 0, pointHoverRadius: 4, pointHoverBackgroundColor: '#0872AD', tension: .35,
      borderRadius: 4, maxBarThickness: 18, order: 1,
    }];
    if (this.prev()) ds.push({
      label: this.prevLabel(), data: this.prev(), borderColor: '#A8C7DD', backgroundColor: bar ? '#D9E6EF' : 'transparent',
      borderWidth: bar ? 0 : 2, borderDash: bar ? undefined : [4, 4], pointRadius: 0, pointHoverRadius: 4, tension: .35,
      borderRadius: 4, maxBarThickness: 18, order: 2,
    });
    this.chart = new Chart(this.cv().nativeElement, {
      type: bar ? 'bar' : 'line',
      data: { labels: this.labels(), datasets: ds },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#1A1A1A', padding: 10, cornerRadius: 8, boxPadding: 4, usePointStyle: true,
            titleFont: { family: 'Space Grotesk', size: 12, weight: 600 }, bodyFont: { size: 12 },
            callbacks: { label: (c: { dataset: { label?: string }; parsed: { y: number | null } }) => ` ${c.dataset.label}: ${nf.format(c.parsed.y ?? 0)}${u ? ' ' + u : ''}` },
          },
        },
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { color: '#8A8A8A', font: { size: 11 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
          y: { beginAtZero: true, grid: { color: '#EBEBEB' }, border: { display: false }, ticks: { color: '#8A8A8A', font: { size: 11 }, maxTicksLimit: 5, callback: (v: string | number) => nf.format(Number(v)) } },
        },
      },
    });
  }

  ngOnDestroy(): void { this.chart?.destroy(); }
}
