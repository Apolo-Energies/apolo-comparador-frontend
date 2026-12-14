import { ThemeService } from '../../../../../../core/services/theme.service';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  ViewChild,
  computed,
  effect,
  inject,
  input,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Chart, ChartConfiguration, Plugin } from 'chart.js';
import { MarketSeries, MarketSeriesPoint } from '../../../../../../core/models/market-data.model';

const num2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const pct1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const dayMonth = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const fullDate = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

/** Resumen del periodo que encabeza la gráfica: lo que se lee antes que la curva. */
interface SeriesStats {
  last: number;
  lastDate: Date;
  change: number | null;
  min: number;
  minDate: Date;
  max: number;
  maxDate: Date;
}

/**
 * Evolución de un precio de mercado (una sola serie). Encabezado con el último valor, la
 * variación del periodo y el rango; debajo, la línea con cruceta y tooltip al pasar.
 * Sin suavizado que invente picos (interpolación monótona) y sin relleno cuando el eje
 * no empieza en cero (un área sobre un eje recortado exagera las subidas).
 */
@Component({
  selector: 'app-market-line-chart',
  standalone: true,
  templateUrl: './market-line-chart.html',
  styles: `
    .mkt-chart__key { width: 0.625rem; height: 0.625rem; border-radius: 3px; background: var(--series); flex-shrink: 0; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketLineChartComponent implements AfterViewInit {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  /** Nombre de la serie: va en el tooltip y en la descripción accesible. */
  readonly legend = input<string>('Serie');
  readonly color = input<string>('#10b981');
  /** Color de la línea en el tema negro (≥ 3:1 sobre #17181A). */
  readonly colorDark = input<string | null>(null);
  readonly series = input<MarketSeries | null>(null);
  readonly loading = input<boolean>(false);
  /** El eje Y empieza en 0 (y entonces el área se rellena). Para precios con poca variación, false. */
  readonly fromZero = input<boolean>(true);

  protected readonly skeletonBars = [35, 55, 42, 70, 50, 65, 80, 60, 75, 48, 62, 90, 72, 58, 82, 68, 55, 78, 64, 88];

  @ViewChild('chartCanvas') private canvasRef?: ElementRef<HTMLCanvasElement>;
  private readonly platformId = inject(PLATFORM_ID);
  private readonly theme = inject(ThemeService);

  private chart: Chart | null = null;
  private chartLib: typeof import('chart.js') | null = null;

  readonly points = computed<MarketSeriesPoint[]>(() =>
    (this.series()?.points ?? []).filter(p => Number.isFinite(p.value) && !Number.isNaN(Date.parse(p.date))));
  readonly hasPoints = computed(() => this.points().length > 0);
  readonly unit = computed(() => this.series()?.unit ?? '');
  readonly lineColor = computed(() => this.theme.portalDark() ? (this.colorDark() ?? this.color()) : this.color());

  /** Más reciente primero: es lo que se consulta. */
  readonly tableRows = computed(() => [...this.points()].reverse().map(p => {
    const t = fullDate.format(new Date(p.date));
    return { date: p.date, value: p.value, label: t.charAt(0).toUpperCase() + t.slice(1) };
  }));

  readonly stats = computed<SeriesStats | null>(() => {
    const pts = this.points();
    if (!pts.length) return null;
    let min = pts[0], max = pts[0];
    for (const p of pts) {
      if (p.value < min.value) min = p;
      if (p.value > max.value) max = p;
    }
    const first = pts[0], last = pts[pts.length - 1];
    return {
      last: last.value,
      lastDate: new Date(last.date),
      change: first.value ? ((last.value - first.value) / Math.abs(first.value)) * 100 : null,
      min: min.value, minDate: new Date(min.date),
      max: max.value, maxDate: new Date(max.date),
    };
  });

  /** Descripción para lectores de pantalla (la gráfica es un canvas). */
  readonly ariaLabel = computed(() => {
    const s = this.stats();
    if (!s) return this.title();
    const u = this.unit();
    return `${this.title()}, ${this.legend()}. Último valor ${this.n2(s.last)} ${u} el ${this.dm(s.lastDate)}. ` +
      `Mínimo ${this.n2(s.min)} el ${this.dm(s.minDate)}, máximo ${this.n2(s.max)} el ${this.dm(s.maxDate)}.`;
  });

  constructor() {
    effect(() => {
      this.points();
      this.color();
      this.fromZero();
      this.theme.portalDark();
      queueMicrotask(() => this.render());
    });
    inject(DestroyRef).onDestroy(() => this.chart?.destroy());
  }

  async ngAfterViewInit(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    this.chartLib = await import('chart.js/auto');
    this.render();
  }

  n2(v: number): string { return num2.format(v); }
  pct(v: number): string { return `${pct1.format(v)} %`; }
  dm(d: Date): string { return dayMonth.format(d).replace('.', ''); }

  private render(): void {
    if (!this.chartLib || !this.canvasRef) return;
    const points = this.points();
    if (points.length === 0) {
      this.chart?.destroy();
      this.chart = null;
      return;
    }

    const dark = this.theme.portalDark();
    const color = dark ? (this.colorDark() ?? this.color()) : this.color();
    const ink = {
      axis: dark ? '#a1a1aa' : '#5f6368',
      grid: dark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.07)',
      surface: dark ? '#17181A' : '#ffffff',
      tipBg: dark ? '#26272b' : '#ffffff',
      tipText: dark ? '#f4f4f5' : '#0f172a',
      tipMuted: dark ? '#a1a1aa' : '#5f6368',
      tipBorder: dark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(15, 23, 42, 0.12)',
      cross: dark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(15, 23, 42, 0.25)',
    };
    const fromZero = this.fromZero();
    const unit = this.unit();
    const dates = points.map(p => new Date(p.date));

    // Cruceta vertical en el punto activo y marca del último valor (con anillo del color de la superficie).
    const overlay: Plugin<'line'> = {
      id: 'marketOverlay',
      afterDatasetsDraw: (chart) => {
        const { ctx, chartArea } = chart;
        const meta = chart.getDatasetMeta(0);
        const lastEl = meta.data[meta.data.length - 1];
        const active = chart.getActiveElements()[0];
        ctx.save();
        if (active) {
          const x = active.element.x;
          ctx.strokeStyle = ink.cross;
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(x, chartArea.top); ctx.lineTo(x, chartArea.bottom); ctx.stroke();
          ctx.setLineDash([]);
        }
        if (lastEl && (!active || active.index !== meta.data.length - 1)) {
          ctx.beginPath();
          ctx.arc(lastEl.x, lastEl.y, 4, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.strokeStyle = ink.surface;
          ctx.lineWidth = 2;
          ctx.fill(); ctx.stroke();
        }
        ctx.restore();
      },
    };

    const config: ChartConfiguration<'line'> = {
      type: 'line',
      data: {
        labels: dates.map(d => this.dm(d)),
        datasets: [
          {
            label: this.legend(),
            data: points.map(p => p.value),
            borderColor: color,
            borderWidth: 2,
            cubicInterpolationMode: 'monotone',
            fill: fromZero ? 'origin' : false,
            backgroundColor: (c) => {
              const area = c.chart.chartArea;
              if (!area) return this.transparent(color, 0.12);
              const g = c.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
              g.addColorStop(0, this.transparent(color, 0.22));
              g.addColorStop(1, this.transparent(color, 0.01));
              return g;
            },
            pointRadius: 0,
            pointHitRadius: 12,
            pointHoverRadius: 5,
            pointHoverBorderWidth: 2,
            pointHoverBackgroundColor: color,
            pointHoverBorderColor: ink.surface,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 400 },
        layout: { padding: { top: 6, right: 6 } },
        interaction: { intersect: false, mode: 'index' },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: ink.tipBg,
            borderColor: ink.tipBorder,
            borderWidth: 1,
            titleColor: ink.tipMuted,
            bodyColor: ink.tipText,
            titleFont: { size: 11, weight: 'normal' },
            bodyFont: { size: 13, weight: 'bold' },
            padding: { x: 12, y: 9 },
            cornerRadius: 8,
            caretSize: 0,
            displayColors: false,
            callbacks: {
              title: (items) => {
                const d = dates[items[0]?.dataIndex ?? 0];
                const t = fullDate.format(d);
                return t.charAt(0).toUpperCase() + t.slice(1);
              },
              label: (ctx) => ctx.parsed.y == null ? '' : `${num2.format(ctx.parsed.y)} ${unit}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { color: ink.grid },
            ticks: { maxTicksLimit: 6, autoSkip: true, maxRotation: 0, color: ink.axis, font: { size: 11 } },
          },
          y: {
            beginAtZero: fromZero,
            grace: fromZero ? 0 : '8%',
            grid: { color: ink.grid },
            border: { display: false },
            ticks: { color: ink.axis, font: { size: 11 }, maxTicksLimit: 5, padding: 8, callback: (v) => num0.format(Number(v)) },
          },
        },
      },
      plugins: [overlay],
    };

    // Cambio de tema o de modo de eje: se recrea; con los mismos ajustes basta con actualizar datos.
    this.chart?.destroy();
    this.chart = new this.chartLib.Chart(this.canvasRef.nativeElement, config);
  }

  private transparent(hex: string, alpha: number): string {
    const cleaned = hex.replace('#', '');
    const bigint = parseInt(cleaned.length === 3 ? cleaned.split('').map(c => c + c).join('') : cleaned, 16);
    const r = (bigint >> 16) & 255;
    const g = (bigint >> 8) & 255;
    const b = bigint & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}
