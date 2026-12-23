import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, PLATFORM_ID, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Chart } from 'chart.js';

export interface TarifaDonut { k: string; pc: number; pk: number; cups: number; kwh: number }

/** Tonos del azul de marca para cada tarifa, de más a menos CUPS. */
export const TARIFA_TONOS = ['#0872AD', '#3A3A3A', '#6B6B6B', '#9A9A9A', '#C4C4C4', '#E2E2E2'];
const F = "'Space Grotesk', sans-serif";
const nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

/** Cartera por tarifa en círculo: anillo exterior CUPS, interior consumo. */
@Component({
  selector: 'app-tarifa-donut',
  standalone: true,
  template: `<div class="td" [class.td--half]="variant() === 'half'" [class.td--sm]="variant() === 'cups' || variant() === 'kwh' || variant() === 'half'"><canvas #cv></canvas>
    @switch (variant()) {
      @case ('rings') { <div class="td__c"><b>CUPS</b><span>fuera</span><b>Consumo</b><span>dentro</span></div> }
      @case ('radial') { }
      @default { <div class="td__c" [class.td__c--half]="variant() === 'half'"><strong>{{ centro() }}</strong><span>{{ metric() === 'kwh' ? 'GWh de consumo' : 'CUPS' }}</span></div> }
    }</div>`,
  styles: [`.td { position: relative; width: 210px; height: 210px; flex: none; }
    .td__c { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; pointer-events: none; font-family: ${F}; line-height: 1.15; }
    .td--sm { width: 170px; height: 170px; } .td--half { height: 100px; }
    .td__c strong { font-size: 20px; font-weight: 600; letter-spacing: -.01em; } .td__c--half { place-content: end center; padding-bottom: 0; }
    .td__c b { font-size: 12px; font-weight: 600; } .td__c span { font-size: 10.5px; color: var(--color-muted-foreground); margin-bottom: 4px; }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TarifaDonutComponent implements OnDestroy {
  readonly tarifas = input.required<TarifaDonut[]>();
  /** rings dos anillos · cups / kwh un círculo · half semicírculo · radial anillos por tarifa */
  readonly variant = input<string>('rings');
  readonly metric = input<'cups' | 'kwh'>('cups');
  protected centro(): string { const t = this.tarifas(); return this.metric() === 'kwh' ? nf1.format(t.reduce((a, x) => a + x.kwh, 0) / 1e6) : nf.format(t.reduce((a, x) => a + x.cups, 0)); }
  private readonly cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private readonly platformId = inject(PLATFORM_ID);
  private lib: typeof import('chart.js') | null = null;
  private chart: { destroy(): void } | null = null;
  private readonly ready = signal(false);

  constructor() {
    afterNextRender(async () => {
      if (!isPlatformBrowser(this.platformId)) return;
      const m = await import('chart.js'); m.Chart.register(...m.registerables);
      this.lib = m; this.ready.set(true);
    });
    effect(() => { const t = this.tarifas(); const v = this.variant(); const m = this.metric(); if (this.ready()) this.draw(t, v, m); });
  }
  ngOnDestroy(): void { this.chart?.destroy(); }

  private draw(ts: TarifaDonut[], v: string, met: 'cups' | 'kwh'): void {
    const el = this.cv()?.nativeElement; if (!el || !this.lib) return;
    this.chart?.destroy();
    const col = ts.map((_, i) => TARIFA_TONOS[i] ?? TARIFA_TONOS[TARIFA_TONOS.length - 1]);
    const ring = { backgroundColor: col, hoverBackgroundColor: col, borderColor: '#fff', borderWidth: 2, borderRadius: 4, spacing: 0 };
    this.chart = new this.lib.Chart(el, {
      type: 'doughnut',
      data: {
        labels: ts.map(t => t.k),
        datasets: (v === 'rings' ? [
          { label: 'CUPS', data: ts.map(t => t.cups), weight: 1.1, ...ring },
          { label: 'Consumo', data: ts.map(t => t.kwh), weight: 1, ...ring },
        ] : v === 'radial' ? ts.slice(0, 4).map((t, i) => ({
          label: t.k, data: [Math.max(t.pk, 1.5), 100 - Math.max(t.pk, 1.5)], backgroundColor: [col[i], '#F1F3F5'], hoverBackgroundColor: [col[i], '#F1F3F5'],
          borderWidth: 4, borderColor: '#fff', hoverBorderColor: '#fff', borderRadius: 999, weight: 1, spacing: 0,
        })) : [
          { label: met === 'kwh' ? 'Consumo' : 'CUPS', data: ts.map(t => (met === 'kwh' ? t.kwh : t.cups)), ...ring },
        ]) as never,
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: v === 'radial' ? '28%' : v === 'rings' ? '52%' : '70%',
        ...(v === 'half' ? { rotation: -90, circumference: 180 } : {}),
        
        animation: { duration: 700 },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#111111', titleColor: '#fff', bodyColor: '#D9D9D9',
            titleFont: { family: F, size: 13, weight: 600 }, bodyFont: { family: F, size: 12.5 },
            padding: { x: 14, y: 12 }, cornerRadius: 12, caretSize: 0, boxPadding: 6, usePointStyle: true,
            callbacks: {
              title: (i: { label: string; datasetIndex: number }[]) => (v === 'radial' ? ts[i[0].datasetIndex].k : i[0].label),
              label: (i: { dataIndex: number; datasetIndex: number }) => { if (v === 'radial') { const t = ts[i.datasetIndex]; return i.dataIndex ? '' : ` ${nf1.format(t.pk)} % del consumo · ${nf1.format(t.kwh / 1e6)} GWh`; } const t = ts[i.dataIndex]; return (v === 'rings' ? i.datasetIndex === 0 : met === 'cups') ? ` ${nf1.format(t.pc)} % de los CUPS · ${nf.format(t.cups)}` : ` ${nf1.format(t.pk)} % del consumo · ${nf1.format(t.kwh / 1e6)} GWh`; },
              labelPointStyle: () => ({ pointStyle: 'circle', rotation: 0 }),
            },
          },
        },
      } as never,
    });
  }
}
