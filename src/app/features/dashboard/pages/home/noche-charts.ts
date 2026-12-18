import { ChangeDetectionStrategy, Component, Directive, ElementRef, OnDestroy, PLATFORM_ID, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Chart, Plugin } from 'chart.js';

/** Gráficas del Panel (estilo del vídeo de referencia): Chart.js en grises sobre negro. */

const UI = "'Geist', 'Inter', system-ui, sans-serif";
const MUTE = '#6E6E73';
const nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
const short = (v: number) => (Math.abs(v) >= 1000 ? `${nf.format(Math.round(v / 100) / 10)}k` : nf.format(v));
const dLong = (d: Date) => { const s = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).format(d).replace(/\./g, ''); return s.charAt(0).toUpperCase() + s.slice(1); };
const dShort = (d: Date) => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' }).format(d).replace(/\./g, '');

let lib: Promise<typeof import('chart.js')> | null = null;
function loadChart(): Promise<typeof import('chart.js')> {
  lib ??= import('chart.js').then(m => { m.Chart.register(...m.registerables); return m; });
  return lib;
}

@Directive()
abstract class NcBase implements OnDestroy {
  protected readonly cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  protected readonly platformId = inject(PLATFORM_ID);
  protected m: typeof import('chart.js') | null = null;
  protected chart: Chart | null = null;
  protected readonly ready = signal(false);
  constructor() {
    afterNextRender(async () => {
      if (!isPlatformBrowser(this.platformId)) return;
      this.m = await loadChart(); this.ready.set(true);
    });
  }
  ngOnDestroy(): void { this.chart?.destroy(); }
}

/* ── Área: línea gris con relleno, guía vertical, cuadro con la fecha y píldora blanca en el eje ── */
@Component({
  selector: 'app-nc-area',
  standalone: true,
  template: `<div class="nc" [style.height.px]="h()"><canvas #cv></canvas></div>`,
  styles: [`:host { display: block; } .nc { position: relative; }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NcAreaComponent extends NcBase {
  readonly dates = input.required<Date[]>();
  readonly values = input.required<number[]>();
  readonly name = input('Valor');
  readonly h = input(220);

  constructor() {
    super();
    effect(() => { const d = this.dates(), v = this.values(), n = this.name(); if (this.ready()) this.draw(d, v, n); });
  }

  private draw(dates: Date[], values: number[], name: string): void {
    const el = this.cv()?.nativeElement; if (!el || !this.m) return;
    this.chart?.destroy();
    const ctx = el.getContext('2d')!;
    const hover: Plugin = {
      id: 'ncHover',
      afterDatasetsDraw(c) {
        const a = c.getActiveElements()[0]; if (!a) return;
        const p = c.getDatasetMeta(0).data[a.index]; const x = p.x, y = p.y, ca = c.chartArea, g = c.ctx;
        g.save();
        g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, ca.top); g.lineTo(x, ca.bottom); g.stroke();
        g.fillStyle = '#EDEDED'; g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
        // Cuadro: fecha arriba, punto + serie + cifra abajo.
        const t1 = dLong(dates[a.index]), t2 = name, t3 = nf.format(values[a.index]);
        g.font = `500 12px ${UI}`; const w1 = g.measureText(t1).width;
        g.font = `400 12px ${UI}`; const w2 = g.measureText(t2).width; g.font = `500 12px ${UI}`; const w3 = g.measureText(t3).width;
        const w = Math.max(w1, 16 + w2 + 24 + w3) + 22, hh = 52;
        const bx = Math.min(Math.max(x + 8, ca.left), ca.right - w), by = Math.max(ca.top, y - hh - 14);
        g.fillStyle = 'rgba(24,24,27,.96)'; g.strokeStyle = 'rgba(255,255,255,.08)';
        g.beginPath(); g.roundRect(bx, by, w, hh, 8); g.fill(); g.stroke();
        g.fillStyle = '#EDEDED'; g.font = `500 12px ${UI}`; g.fillText(t1, bx + 11, by + 19);
        g.fillStyle = '#8E8E93'; g.beginPath(); g.arc(bx + 14, by + 36, 2.5, 0, Math.PI * 2); g.fill();
        g.font = `400 12px ${UI}`; g.fillText(t2, bx + 23, by + 40);
        g.fillStyle = '#EDEDED'; g.font = `500 12px ${UI}`; g.textAlign = 'right'; g.fillText(t3, bx + w - 11, by + 40);
        // Píldora blanca con la fecha sobre el eje X.
        g.textAlign = 'center'; g.font = `500 11.5px ${UI}`;
        const pl = dShort(dates[a.index]), pw = g.measureText(pl).width + 22, py = ca.bottom + 6;
        g.fillStyle = '#F2F2F2'; g.beginPath(); g.roundRect(x - pw / 2, py, pw, 22, 11); g.fill();
        g.fillStyle = '#0A0A0A'; g.fillText(pl, x, py + 15);
        g.restore();
      },
    };
    const grad = ctx.createLinearGradient(0, 0, 0, this.h());
    grad.addColorStop(0, 'rgba(255,255,255,.10)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    this.chart = new this.m.Chart(ctx, {
      type: 'line',
      data: { labels: dates.map(dShort), datasets: [{ data: values, borderColor: '#8E8E93', borderWidth: 1.6, backgroundColor: grad, fill: true, tension: 0.35, pointRadius: 0, pointHoverRadius: 0 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 500 },
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 6, bottom: 4 } },
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { color: MUTE, font: { family: UI, size: 11.5 }, maxTicksLimit: 6, maxRotation: 0, padding: 10 } },
          y: { grid: { display: false }, border: { display: false }, beginAtZero: true, ticks: { color: MUTE, font: { family: UI, size: 11.5 }, maxTicksLimit: 6, padding: 10, callback: v => short(Number(v)) } },
        },
      },
      plugins: [hover],
    });
  }
}

/* ── Barras: grises con degradado, la mayor destacada con su fecha encima, cuadro al pasar el ratón ── */
@Component({
  selector: 'app-nc-bars',
  standalone: true,
  template: `<div class="nc" [style.height.px]="h()"><canvas #cv></canvas></div>`,
  styles: [`:host { display: block; } .nc { position: relative; }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NcBarsComponent extends NcBase {
  readonly dates = input.required<Date[]>();
  readonly values = input.required<number[]>();
  readonly name = input('Altas');
  readonly h = input(240);

  constructor() {
    super();
    effect(() => { const d = this.dates(), v = this.values(), n = this.name(); if (this.ready()) this.draw(d, v, n); });
  }

  private draw(dates: Date[], values: number[], name: string): void {
    const el = this.cv()?.nativeElement; if (!el || !this.m) return;
    this.chart?.destroy();
    const ctx = el.getContext('2d')!;
    const iMax = values.reduce((b, v, i) => (v > values[b] ? i : b), 0);
    const marks: Plugin = {
      id: 'ncBarMarks',
      afterDatasetsDraw(c) {
        const g = c.ctx, meta = c.getDatasetMeta(0), ca = c.chartArea;
        g.save(); g.textAlign = 'center';
        const pm = meta.data[iMax];
        if (pm && values[iMax] > 0) { g.fillStyle = '#EDEDED'; g.font = `500 11.5px ${UI}`; g.fillText(dShort(dates[iMax]), pm.x, pm.y - 8); }
        const a = c.getActiveElements()[0];
        if (a) {
          const p = meta.data[a.index], d = dates[a.index];
          const t1 = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, t2 = name, t3 = nf.format(values[a.index]);
          g.textAlign = 'left'; g.font = `500 12px ${UI}`;
          const w = Math.max(g.measureText(t1).width, g.measureText(t2).width + 30 + g.measureText(t3).width) + 20, hh = 46;
          const bx = Math.min(Math.max(p.x + 10, ca.left), ca.right - w), by = Math.max(ca.top, p.y - hh / 2);
          g.fillStyle = 'rgba(24,24,27,.96)'; g.strokeStyle = 'rgba(255,255,255,.08)'; g.beginPath(); g.roundRect(bx, by, w, hh, 7); g.fill(); g.stroke();
          g.fillStyle = '#EDEDED'; g.fillText(t1, bx + 10, by + 18);
          g.fillStyle = '#8E8E93'; g.font = `400 12px ${UI}`; g.fillText(t2, bx + 10, by + 35);
          g.fillStyle = '#EDEDED'; g.font = `500 12px ${UI}`; g.textAlign = 'right'; g.fillText(t3, bx + w - 10, by + 35);
        }
        g.restore();
      },
    };
    const colors = (c: { chart: Chart; dataIndex: number }) => {
      const ca = c.chart.chartArea; if (!ca) return '#2A2A2D';
      const active = c.chart.getActiveElements()[0]?.index;
      if (c.dataIndex === iMax || c.dataIndex === active) {
        const gg = c.chart.ctx.createLinearGradient(0, ca.top, 0, ca.bottom); gg.addColorStop(0, '#9A9AA0'); gg.addColorStop(1, '#5E5E63'); return gg;
      }
      const gg = c.chart.ctx.createLinearGradient(0, ca.top, 0, ca.bottom); gg.addColorStop(0, '#3A3A3E'); gg.addColorStop(1, '#161618'); return gg;
    };
    this.chart = new this.m.Chart(ctx, {
      type: 'bar',
      data: { labels: dates.map(dShort), datasets: [{ data: values, backgroundColor: colors as never, borderRadius: { topLeft: 3, topRight: 3 }, borderSkipped: 'bottom', categoryPercentage: 0.82, barPercentage: 0.86 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 500 },
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 22 } },
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        onHover: (_e, _a, c) => c.update('none'),
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { color: MUTE, font: { family: UI, size: 11.5 }, maxTicksLimit: 7, maxRotation: 0, padding: 8 } },
          y: { grid: { display: false }, border: { display: false }, beginAtZero: true, ticks: { color: MUTE, font: { family: UI, size: 11.5 }, maxTicksLimit: 5, padding: 10, callback: v => short(Number(v)) } },
        },
      },
      plugins: [marks],
    });
  }
}

/* ── Medidor: arco de 270° hecho de rayitas (anillo de Chart.js partido en 64 trozos) ── */
@Component({
  selector: 'app-nc-gauge',
  standalone: true,
  template: `<div class="nc" [style.height.px]="size()" [style.width.px]="size()"><canvas #cv></canvas><ng-content /></div>`,
  styles: [`:host { display: block; } .nc { position: relative; margin: 0 auto; }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NcGaugeComponent extends NcBase {
  /** Parte llena, de 0 a 1. */
  readonly value = input.required<number>();
  readonly size = input(220);

  constructor() {
    super();
    effect(() => { const v = this.value(); if (this.ready()) this.draw(v); });
  }

  private draw(v: number): void {
    const el = this.cv()?.nativeElement; if (!el || !this.m) return;
    this.chart?.destroy();
    const N = 64, on = Math.round(Math.max(0, Math.min(1, v)) * N);
    const col = Array.from({ length: N }, (_, i) => {
      if (i >= on) return 'rgba(255,255,255,.07)';
      const t = on > 1 ? i / (on - 1) : 1; const a = 0.35 + 0.6 * t;
      return `rgba(235,235,240,${a.toFixed(2)})`;
    });
    this.chart = new this.m.Chart(el.getContext('2d')!, {
      type: 'doughnut',
      data: { datasets: [{ data: Array(N).fill(1), backgroundColor: col, borderColor: '#0B0B0C', borderWidth: 2.2, hoverOffset: 0 }] },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '76%', rotation: -135, circumference: 270, animation: { duration: 600 },
        events: [], plugins: { legend: { display: false }, tooltip: { enabled: false } },
      },
    });
  }
}
