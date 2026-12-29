import { ChangeDetectionStrategy, Component, Directive, ElementRef, OnDestroy, PLATFORM_ID, afterNextRender, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Chart, Plugin } from 'chart.js';
import { ThemeService } from '../../../core/services/theme.service';
import { fmtDayLong, fmtDayShort, nfGroup } from '../../../core/helpers/format';

/**
 * Gráficas del diseño «noche» (Panel, Mercado, SIPS): Chart.js en escala de grises, con verde y rojo
 * solo para subidas y bajadas. Se repintan al cambiar el tema (ThemeService). Los colores de cada tema
 * están en PAL: un canvas no lee variables CSS, así que se mantienen a la par de src/styles/tokens.css.
 */

const UI = "'Geist', 'Inter', system-ui, sans-serif";
/** Colores de las gráficas en modo negro y blanco. */
const PAL = {
  dark: { mute: '#6E6E73', guide: 'rgba(255,255,255,.22)', dot: '#EDEDED', tipBg: 'rgba(24,24,27,.96)', tipLine: 'rgba(255,255,255,.08)', tipT: '#EDEDED', tipM: '#8E8E93', down: '#F2555A', line2: '#B4B4BA',
    pill: '#F2F2F2', pillT: '#0A0A0A', line: '#8E8E93', fillA: 'rgba(255,255,255,.10)', fillB: 'rgba(255,255,255,0)',
    barHi: ['#9A9AA0', '#5E5E63'], bar: ['#3A3A3E', '#161618'], label: '#EDEDED', gOff: 'rgba(255,255,255,.07)', gOn: '235,235,240', gGap: '#0A0A0B' },
  light: { mute: '#A1A1AA', guide: 'rgba(0,0,0,.18)', dot: '#0A0A0B', tipBg: 'rgba(255,255,255,.98)', tipLine: 'rgba(0,0,0,.10)', tipT: '#0A0A0B', tipM: '#71717A', down: '#DC2626', line2: '#A1A1AA',
    pill: '#111113', pillT: '#FFFFFF', line: '#52525B', fillA: 'rgba(0,0,0,.07)', fillB: 'rgba(0,0,0,0)',
    barHi: ['#3F3F46', '#18181B'], bar: ['#E4E4E7', '#F4F4F5'], label: '#0A0A0B', gOff: 'rgba(0,0,0,.08)', gOn: '30,30,34', gGap: '#FFFFFF' },
};
type Pal = typeof PAL.dark;
const nf = nfGroup;
const short = (v: number) => (Math.abs(v) >= 1000 ? `${nf.format(Math.round(v / 100) / 10)}k` : nf.format(v));
const dLong = fmtDayLong;
const dShort = fmtDayShort;

/** Sin animar la entrada si el usuario lo pide. */
const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

let lib: Promise<typeof import('chart.js')> | null = null;
function loadChart(): Promise<typeof import('chart.js')> {
  lib ??= import('chart.js').then(m => { m.Chart.register(...m.registerables); return m; });
  return lib;
}

/**
 * Base de todas las gráficas Chart.js del portal: carga diferida de la librería (una sola vez),
 * tema claro/oscuro, `ready` cuando se puede dibujar y destrucción al salir. La usan también las
 * gráficas de SIPS (sips-chart.ts).
 */
@Directive()
export abstract class NcBase implements OnDestroy {
  protected readonly cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  protected readonly platformId = inject(PLATFORM_ID);
  protected m: typeof import('chart.js') | null = null;
  protected chart: Chart | null = null;
  protected readonly ready = signal(false);
  private readonly theme = inject(ThemeService);
  protected readonly tone = computed<'dark' | 'light'>(() => (this.theme.isDark() ? 'dark' : 'light'));
  protected get P(): Pal { return PAL[this.tone()]; }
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
  template: `<div class="nc" [style.height.px]="h()"><canvas #cv></canvas></div>`,
  styles: [`:host { display: block; } .nc { position: relative; }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NcAreaComponent extends NcBase {
  readonly dates = input.required<Date[]>();
  readonly values = input.required<number[]>();
  readonly name = input('Valor');
  readonly h = input(220);
  /** Segunda serie opcional (línea sin relleno): «down» = roja discontinua (bajas), «soft» = gris. */
  readonly values2 = input<number[] | null>(null);
  readonly name2 = input('');
  readonly kind2 = input<'down' | 'soft'>('soft');
  /** Texto tras la cifra del cuadro, p. ej. « MWh». */
  readonly unit = input('');
  /** false: el eje Y se ajusta a los datos en vez de empezar en 0 (precios de mercado). */
  readonly zero = input(true);
  /** Decimales en el cuadro (los precios llevan 2). */
  readonly dec = input<number | null>(null);

  constructor() {
    super();
    effect(() => { const d = this.dates(), v = this.values(), n = this.name(); this.values2(); this.name2(); this.kind2(); this.unit(); this.zero(); this.dec(); this.tone(); if (this.ready()) this.draw(d, v, n); });
  }

  private draw(dates: Date[], values: number[], name: string): void {
    const v2 = this.values2(), n2 = this.name2(), k2 = this.kind2(), unit = this.unit();
    const dec = this.dec(), zero = this.zero();
    const fmtV = (v: number) => (dec != null ? v.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : Math.abs(v) < 100 && v % 1 ? nf.format(Math.round(v * 10) / 10) : nf.format(Math.round(v))) + unit;
    const all = [...values, ...(v2 ?? [])], lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.15 || 1;
    const el = this.cv()?.nativeElement; if (!el || !this.m) return;
    this.chart?.destroy();
    const ctx = el.getContext('2d')!;
    const P = this.P;
    const hover: Plugin = {
      id: 'ncHover',
      afterDatasetsDraw(c) {
        const a = c.getActiveElements()[0]; if (!a) return;
        const p = c.getDatasetMeta(0).data[a.index]; const x = p.x, y = p.y, ca = c.chartArea, g = c.ctx;
        g.save();
        g.strokeStyle = P.guide; g.lineWidth = 1; g.beginPath(); g.moveTo(x, ca.top); g.lineTo(x, ca.bottom); g.stroke();
        g.fillStyle = P.dot; g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
        // Cuadro: fecha arriba, punto + serie + cifra abajo.
        const t1 = dLong(dates[a.index]), t2 = name, t3 = fmtV(values[a.index]);
        const u2 = v2 ? n2 : '', u3 = v2 ? fmtV(v2[a.index] ?? 0) : '';
        g.font = `500 12px ${UI}`; const w1 = g.measureText(t1).width;
        g.font = `400 12px ${UI}`; const w2 = Math.max(g.measureText(t2).width, g.measureText(u2).width); g.font = `500 12px ${UI}`; const w3 = Math.max(g.measureText(t3).width, g.measureText(u3).width);
        const w = Math.max(w1, 16 + w2 + 24 + w3) + 22, hh = v2 ? 72 : 52;
        const bx = Math.min(Math.max(x + 8, ca.left), ca.right - w), by = Math.max(ca.top, y - hh - 14);
        g.fillStyle = P.tipBg; g.strokeStyle = P.tipLine;
        g.beginPath(); g.roundRect(bx, by, w, hh, 8); g.fill(); g.stroke();
        g.fillStyle = P.tipT; g.font = `500 12px ${UI}`; g.fillText(t1, bx + 11, by + 19);
        g.fillStyle = P.tipM; g.beginPath(); g.arc(bx + 14, by + 36, 2.5, 0, Math.PI * 2); g.fill();
        g.font = `400 12px ${UI}`; g.fillText(t2, bx + 23, by + 40);
        g.fillStyle = P.tipT; g.font = `500 12px ${UI}`; g.textAlign = 'right'; g.fillText(t3, bx + w - 11, by + 40);
        if (v2) {
          g.textAlign = 'left'; g.fillStyle = k2 === 'down' ? P.down : P.line2; g.beginPath(); g.arc(bx + 14, by + 56, 2.5, 0, Math.PI * 2); g.fill();
          g.fillStyle = P.tipM; g.font = `400 12px ${UI}`; g.fillText(u2, bx + 23, by + 60);
          g.fillStyle = P.tipT; g.font = `500 12px ${UI}`; g.textAlign = 'right'; g.fillText(u3, bx + w - 11, by + 60);
        }
        // Píldora blanca con la fecha sobre el eje X.
        g.textAlign = 'center'; g.font = `500 11.5px ${UI}`;
        const pl = dShort(dates[a.index]), pw = g.measureText(pl).width + 22, py = ca.bottom + 6;
        g.fillStyle = P.pill; g.beginPath(); g.roundRect(x - pw / 2, py, pw, 22, 11); g.fill();
        g.fillStyle = P.pillT; g.fillText(pl, x, py + 15);
        g.restore();
      },
    };
    const grad = ctx.createLinearGradient(0, 0, 0, this.h());
    grad.addColorStop(0, P.fillA); grad.addColorStop(1, P.fillB);
    this.chart = new this.m.Chart(ctx, {
      type: 'line',
      data: { labels: dates.map(dShort), datasets: [
        { data: values, borderColor: P.line, borderWidth: 1.6, backgroundColor: grad, fill: zero ? true : 'start', tension: 0.35, pointRadius: 0, pointHoverRadius: 0 },
        ...(v2 ? [{ data: v2, borderColor: k2 === 'down' ? P.down : P.line2, borderWidth: 1.4, borderDash: k2 === 'down' ? [5, 4] : [], fill: false, tension: 0.35, pointRadius: 0, pointHoverRadius: 0 }] : []),
      ] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: reducedMotion() ? 0 : 500 },
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 6, bottom: 4 } },
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { color: P.mute, font: { family: UI, size: 11.5 }, maxTicksLimit: 6, maxRotation: 0, padding: 10 } },
          y: { grid: { display: false }, border: { display: false }, beginAtZero: zero, ...(zero ? {} : { min: Math.max(0, Math.floor(lo - pad)), max: Math.ceil(hi + pad) }), ticks: { color: P.mute, font: { family: UI, size: 11.5 }, maxTicksLimit: 6, padding: 10, callback: v => short(Number(v)) } },
        },
      },
      plugins: [hover],
    });
  }
}

/* ── Barras: grises con degradado, la mayor destacada con su fecha encima, cuadro al pasar el ratón ── */
@Component({
  selector: 'app-nc-bars',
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
    effect(() => { const d = this.dates(), v = this.values(), n = this.name(); this.tone(); if (this.ready()) this.draw(d, v, n); });
  }

  private draw(dates: Date[], values: number[], name: string): void {
    const el = this.cv()?.nativeElement; if (!el || !this.m) return;
    this.chart?.destroy();
    const ctx = el.getContext('2d')!;
    const P = this.P;
    const iMax = values.reduce((b, v, i) => (v > values[b] ? i : b), 0);
    const marks: Plugin = {
      id: 'ncBarMarks',
      afterDatasetsDraw(c) {
        const g = c.ctx, meta = c.getDatasetMeta(0), ca = c.chartArea;
        g.save(); g.textAlign = 'center';
        const pm = meta.data[iMax];
        if (pm && values[iMax] > 0) { g.fillStyle = P.label; g.font = `500 11.5px ${UI}`; g.fillText(dShort(dates[iMax]), pm.x, pm.y - 8); }
        const a = c.getActiveElements()[0];
        if (a) {
          const p = meta.data[a.index], d = dates[a.index];
          const t1 = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, t2 = name, t3 = nf.format(values[a.index]);
          g.textAlign = 'left'; g.font = `500 12px ${UI}`;
          const w = Math.max(g.measureText(t1).width, g.measureText(t2).width + 30 + g.measureText(t3).width) + 20, hh = 46;
          const bx = Math.min(Math.max(p.x + 10, ca.left), ca.right - w), by = Math.max(ca.top, p.y - hh / 2);
          g.fillStyle = P.tipBg; g.strokeStyle = P.tipLine; g.beginPath(); g.roundRect(bx, by, w, hh, 7); g.fill(); g.stroke();
          g.fillStyle = P.tipT; g.fillText(t1, bx + 10, by + 18);
          g.fillStyle = P.tipM; g.font = `400 12px ${UI}`; g.fillText(t2, bx + 10, by + 35);
          g.fillStyle = P.tipT; g.font = `500 12px ${UI}`; g.textAlign = 'right'; g.fillText(t3, bx + w - 10, by + 35);
        }
        g.restore();
      },
    };
    const colors = (c: { chart: Chart; dataIndex: number }) => {
      const ca = c.chart.chartArea; if (!ca) return P.bar[0];
      const active = c.chart.getActiveElements()[0]?.index;
      if (c.dataIndex === iMax || c.dataIndex === active) {
        const gg = c.chart.ctx.createLinearGradient(0, ca.top, 0, ca.bottom); gg.addColorStop(0, P.barHi[0]); gg.addColorStop(1, P.barHi[1]); return gg;
      }
      const gg = c.chart.ctx.createLinearGradient(0, ca.top, 0, ca.bottom); gg.addColorStop(0, P.bar[0]); gg.addColorStop(1, P.bar[1]); return gg;
    };
    this.chart = new this.m.Chart(ctx, {
      type: 'bar',
      data: { labels: dates.map(dShort), datasets: [{ data: values, backgroundColor: colors as never, borderRadius: { topLeft: 3, topRight: 3 }, borderSkipped: 'bottom', minBarLength: 3, categoryPercentage: 0.82, barPercentage: 0.86 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: reducedMotion() ? 0 : 500 },
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 22 } },
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        onHover: (_e, _a, c) => c.update('none'),
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { color: P.mute, font: { family: UI, size: 11.5 }, maxTicksLimit: 7, maxRotation: 0, padding: 8 } },
          y: { grid: { display: false }, border: { display: false }, beginAtZero: true, ticks: { color: P.mute, font: { family: UI, size: 11.5 }, maxTicksLimit: 5, padding: 10, callback: v => short(Number(v)) } },
        },
      },
      plugins: [marks],
    });
  }
}

/* ── Medidor: arco de 270° hecho de rayitas (anillo de Chart.js partido en 64 trozos) ── */
/** Tonos de los tramos del medidor (también los usa la leyenda). */
export const GAUGE_ALPHA = [0.95, 0.6, 0.36, 0.2];

@Component({
  selector: 'app-nc-gauge',
  template: `<div class="nc" [style.height.px]="size()" [style.width.px]="size()"><canvas #cv></canvas><ng-content /></div>`,
  styles: [`:host { display: block; } .nc { position: relative; margin: 0 auto; }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NcGaugeComponent extends NcBase {
  /** Parte llena, de 0 a 1. */
  readonly value = input.required<number>();
  readonly size = input(220);
  /** Reparto opcional en tramos (cuotas de 0 a 1, en orden); cada tramo va en un tono, del más fuerte al más suave. */
  readonly parts = input<number[] | null>(null);
  /** Color de cada tramo (si falta, va en gris con su tono). */
  readonly colors = input<string[] | null>(null);

  constructor() {
    super();
    effect(() => { const v = this.value(), pa = this.parts(); this.colors(); this.tone(); if (this.ready()) this.draw(v, pa); });
  }

  private draw(v: number, parts: number[] | null): void {
    const cs = this.colors();
    const el = this.cv()?.nativeElement; if (!el || !this.m) return;
    this.chart?.destroy();
    const P = this.P;
    const N = 64;
    let col: string[];
    if (parts && parts.length) {
      // Rayitas por tramo, redondeando de forma que cada tramo con algo tenga al menos una.
      const ends: number[] = []; let acc = 0;
      for (const sh of parts) { acc += Math.max(0, sh); ends.push(Math.round(Math.min(1, acc) * N)); }
      col = Array.from({ length: N }, (_, i) => {
        const k = ends.findIndex(e => i < e);
        if (k < 0) return P.gOff;
        if (cs?.[k]) return cs[k];
        return `rgba(${P.gOn},${GAUGE_ALPHA[Math.min(k, GAUGE_ALPHA.length - 1)]})`;
      });
    } else {
      const on = Math.round(Math.max(0, Math.min(1, v)) * N);
      col = Array.from({ length: N }, (_, i) => {
        if (i >= on) return P.gOff;
        const t = on > 1 ? i / (on - 1) : 1; const a = 0.35 + 0.6 * t;
        return `rgba(${P.gOn},${a.toFixed(2)})`;
      });
    }
    this.chart = new this.m.Chart(el.getContext('2d')!, {
      type: 'doughnut',
      data: { datasets: [{ data: Array(N).fill(1), backgroundColor: col, borderColor: P.gGap, borderWidth: 2.2, hoverOffset: 0 }] },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '76%', rotation: -135, circumference: 270, animation: { duration: reducedMotion() ? 0 : 600 },
        events: [], plugins: { legend: { display: false }, tooltip: { enabled: false } },
      },
    });
  }
}
