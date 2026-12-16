import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, PLATFORM_ID, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Chart } from 'chart.js';

export interface TarifaDonut { k: string; pc: number; pk: number; cups: number; kwh: number }

/** Tonos del azul de marca para cada tarifa, de más a menos CUPS. */
export const TARIFA_TONOS = ['#0872AD', '#3D94C8', '#76B4DB', '#A8D0EA', '#D0E6F4', '#C9CED6'];
const F = "'Space Grotesk', sans-serif";
const nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

/** Cartera por tarifa en círculo: anillo exterior CUPS, interior consumo. */
@Component({
  selector: 'app-tarifa-donut',
  standalone: true,
  template: `<div class="td"><canvas #cv></canvas><div class="td__c"><b>CUPS</b><span>fuera</span><b>Consumo</b><span>dentro</span></div></div>`,
  styles: [`.td { position: relative; width: 210px; height: 210px; flex: none; }
    .td__c { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; pointer-events: none; font-family: ${F}; line-height: 1.15; }
    .td__c b { font-size: 12px; font-weight: 600; } .td__c span { font-size: 10.5px; color: var(--color-muted-foreground); margin-bottom: 4px; }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TarifaDonutComponent implements OnDestroy {
  readonly tarifas = input.required<TarifaDonut[]>();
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
    effect(() => { const t = this.tarifas(); if (this.ready()) this.draw(t); });
  }
  ngOnDestroy(): void { this.chart?.destroy(); }

  private draw(ts: TarifaDonut[]): void {
    const el = this.cv()?.nativeElement; if (!el || !this.lib) return;
    this.chart?.destroy();
    const col = ts.map((_, i) => TARIFA_TONOS[i] ?? TARIFA_TONOS[TARIFA_TONOS.length - 1]);
    const ring = { backgroundColor: col, hoverBackgroundColor: col, borderColor: '#fff', borderWidth: 2, borderRadius: 4, spacing: 0 };
    this.chart = new this.lib.Chart(el, {
      type: 'doughnut',
      data: {
        labels: ts.map(t => t.k),
        datasets: [
          { label: 'CUPS', data: ts.map(t => t.cups), weight: 1.1, ...ring },
          { label: 'Consumo', data: ts.map(t => t.kwh), weight: 1, ...ring },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '52%',
        animation: { duration: 700 },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#111111', titleColor: '#fff', bodyColor: '#D9D9D9',
            titleFont: { family: F, size: 13, weight: 600 }, bodyFont: { family: F, size: 12.5 },
            padding: { x: 14, y: 12 }, cornerRadius: 12, caretSize: 0, boxPadding: 6, usePointStyle: true,
            callbacks: {
              title: (i: { label: string }[]) => i[0].label,
              label: (i: { dataIndex: number; datasetIndex: number }) => { const t = ts[i.dataIndex]; return i.datasetIndex === 0 ? ` ${nf1.format(t.pc)} % de los CUPS · ${nf.format(t.cups)}` : ` ${nf1.format(t.pk)} % del consumo · ${nf1.format(t.kwh / 1e6)} GWh`; },
              labelPointStyle: () => ({ pointStyle: 'circle', rotation: 0 }),
            },
          },
        },
      } as never,
    });
  }
}
