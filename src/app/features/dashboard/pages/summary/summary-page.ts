import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, signal, untracked, viewChild } from '@angular/core';
import { AuthService } from '@apolo-energies/auth';
import { Observable } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import { ContractService } from '../../../../core/services/contract.service';
import { TramitacionService } from '../../../../core/services/tramitacion.service';
import { EnergyExpertService, AltasBajasPoint, PieSegment, LiquidacionesKpis, InvoicesKpis } from '../../../../core/services/energy-expert.service';
import { OpportunityCountsStore } from '../../../../core/services/opportunity-counts.store';
import { CollaboratorScopeService } from '../../../../core/services/collaborator-scope.service';
import { BrandModulesService } from '../../../../core/services/brand-modules.service';
import { getUserRoles } from '../../../../core/helpers/auth.utils';
import { ContratosCards } from '../../../../core/models/contrato.model';
import { RouterLink } from '@angular/router';
import { StatCardComponent, StatState } from '../../../../shared/ui/stat-card/stat-card';
import { PageHeaderComponent } from '../../../../shared/ui/page-header/page-header';
import { SectionTitleComponent } from '../../../../shared/ui/section-title/section-title';

/** Estado de un bloque que carga de forma independiente. */
interface Block<T> { state: StatState; data: T | null; }

const CONTRACTS_URL = '/dashboard/contratos/contratos';

// es-ES no separa los miles en números de 4 cifras (1639); 'always' da 1.639.
const ALWAYS = { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions;
const nf   = new Intl.NumberFormat('es-ES', ALWAYS);
const eurf = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, ...ALWAYS });

/**
 * Color por estado del contrato: el mismo en las tarjetas y el donut, ligado al estado (no al
 * orden), así un dato que crece no repinta al resto. Paleta validada en styles.css (--estado-*).
 */
export const ESTADO_TONE = {
  activos:      'var(--estado-activos)',
  paraFirma:    'var(--estado-firma)',
  paraTramitar: 'var(--estado-tramitar)',
  bajas:        'var(--estado-bajas)',
  estudios:     'var(--estado-estudio)',
} as const;

/** Segmentos del backend → nombre claro y color de su estado. */
const TIPO: { match: RegExp; label: string; tone: string }[] = [
  { match: /activ/i,        label: 'Activos',           tone: ESTADO_TONE.activos },
  { match: /baja/i,         label: 'Bajas (12 meses)',  tone: ESTADO_TONE.bajas },
  { match: /firma/i,        label: 'Para firma',        tone: ESTADO_TONE.paraFirma },
  { match: /tramit/i,       label: 'Para tramitar',     tone: ESTADO_TONE.paraTramitar },
  { match: /estudio/i,      label: 'En estudio',        tone: ESTADO_TONE.estudios },
];

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MES_LARGO = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' });

/** "2026/Ene" (o la fecha del punto) → mes corto, año y nombre completo para el tooltip. */
function parseMes(p: AltasBajasPoint): { mes: string; anio: string; largo: string } {
  const m = /(\d{4})\D+([A-Za-zÁÉÍÓÚáéíóú]{3})/.exec(p.etiqueta ?? '');
  if (m) {
    const i = MESES.indexOf(m[2].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    const largo = i >= 0 ? MES_LARGO.format(new Date(+m[1], i, 1)) : p.etiqueta;
    return { mes: m[2].toLowerCase(), anio: m[1], largo: largo.charAt(0).toUpperCase() + largo.slice(1) };
  }
  return { mes: p.etiqueta, anio: '', largo: p.etiqueta };
}
/** Paso de eje "redondo" (1, 2, 5 × 10^n) para que las marcas sean legibles. */
function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/**
 * Resumen de la cartera. Solo endpoints existentes, que el backend
 * ya filtra por la delegación del usuario; un bloque que falla no rompe el resto.
 */
@Component({
  selector: 'app-summary-page',
  standalone: true,
  imports: [RouterLink, StatCardComponent, PageHeaderComponent, SectionTitleComponent],
  templateUrl: './summary-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SummaryPage {
  private readonly contracts = inject(ContractService);
  private readonly tramitacion = inject(TramitacionService);
  private readonly ee = inject(EnergyExpertService);
  private readonly counts = inject(OpportunityCountsStore);
  private readonly auth = inject(AuthService);
  private readonly brandModules = inject(BrandModulesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  /** "Ver como colaborador" del Master: los contratos siguen la selección, igual que en Contratos. */
  readonly scope = inject(CollaboratorScopeService);

  readonly contractsUrl = CONTRACTS_URL;
  readonly tone = ESTADO_TONE;

  /** Ancho real del gráfico: el SVG se dibuja a su tamaño (no se escala), así el texto mide 11 px de verdad. */
  private readonly chartBox = viewChild<ElementRef<HTMLElement>>('chartBox');
  readonly chartW = signal(640);
  /** Alto disponible para el gráfico (crece con la pantalla; entre 170 y 340 px de barras). */
  readonly chartH = signal(204);
  readonly opportunitiesUrl = '/dashboard/analytics/opportunities';
  /** % de cada estado sobre el total de la cartera (barra de las tarjetas de arriba). */
  readonly shares = computed(() => {
    const c = this.cards().data;
    if (!c) return null;
    const v = { activos: c.activos ?? 0, paraFirma: c.paraFirma ?? 0, paraTramitar: c.paraTramitar ?? 0, bajas: c.bajas ?? 0, estudios: c.estudios ?? 0 };
    const total = Object.values(v).reduce((a, n) => a + n, 0);
    if (!total) return null;
    const pct = (n: number) => (n / total) * 100;
    return { activos: pct(v.activos), paraFirma: pct(v.paraFirma), paraTramitar: pct(v.paraTramitar), bajas: pct(v.bajas), estudios: pct(v.estudios) };
  });

  /** Facturas de Energy Expert: solo Master tiene esa pantalla. */
  readonly invoicesUrl = '/dashboard/energies/invoices';
  readonly isMaster = computed(() => getUserRoles(this.auth.currentUser()).includes('Master'));

  /** Desglose del neto: lo emitido y el resto (activas y otras, que pueden restar). */
  readonly liquidacionesHint = computed(() => {
    const d = this.liquidaciones().data;
    if (!d) return null;
    const resto = (d.importeTotal ?? 0) - (d.importeEmitidas ?? 0);
    return `Emitidas ${this.eur(d.importeEmitidas)} · activas y otras ${resto > 0 ? '+' : ''}${this.eur(resto)} · ${this.fmt(d.numeroTotal)} liquidaciones`;
  });

  readonly cards       = signal<Block<ContratosCards>>({ state: 'loading', data: null });
  readonly enTramite   = signal<Block<number>>({ state: 'loading', data: null });
  readonly impagadas   = signal<Block<InvoicesKpis>>({ state: 'loading', data: null });
  readonly liquidaciones = signal<Block<LiquidacionesKpis>>({ state: 'loading', data: null });
  readonly altasBajas  = signal<Block<AltasBajasPoint[]>>({ state: 'loading', data: null });
  readonly porTipo     = signal<Block<PieSegment[]>>({ state: 'loading', data: null });

  /** El Colaborador no tiene Oportunidades de gas: mismo criterio que el menú y el Inicio. */
  private readonly isColaborador = computed(() => {
    const roles = getUserRoles(this.auth.currentUser());
    return (roles.includes('Colaborador') || roles.includes('Colaborador - Referenciador')) && !roles.includes('Master');
  });

  readonly showOportunidades = environment.features.opportunities && this.brandModules.brandAllows('opportunities');
  readonly oportunidadesHint = computed(() => this.isColaborador() ? 'Oportunidades de luz' : 'Luz y gas');

  readonly pendientes = computed(() => {
    const b = this.counts.badges();
    return b ? (b.electricity ?? 0) + (this.isColaborador() ? 0 : (b.gas ?? 0)) : null;
  });

  readonly pendientesState = computed<StatState>(() =>
    this.pendientes() !== null ? 'ok' : this.counts.failed() ? 'error' : 'loading');

  constructor() {
    afterNextRender(() => {
      const ro = new ResizeObserver(([e]) => {
        const w = Math.round(e.contentRect.width), h = Math.round(e.contentRect.height);
        if (w > 0) this.chartW.set(w);
        if (h > 0) this.chartH.set(h);
      });
      effect(() => { const el = this.chartBox()?.nativeElement; ro.disconnect(); if (el) ro.observe(el); }, { injector: this.injector });
      this.destroyRef.onDestroy(() => ro.disconnect());
    });
    if (this.showOportunidades) this.counts.ensureLoaded();
    this.loadAll();
    // Recarga los contratos al cambiar el colaborador elegido (la primera carga ya la hace loadAll).
    let first = true;
    effect(() => {
      this.scope.selected();
      if (first) { first = false; return; }
      untracked(() => this.loadCards());
    });
  }

  retryPendientes(): void { this.counts.ensureLoaded(); }

  loadAll(): void {
    this.loadCards(); this.loadTramite(); this.loadImpagadas();
    this.loadLiquidaciones(); this.loadAltasBajas(); this.loadPorTipo();
  }

  loadCards():         void { this.load(this.cards,         this.contracts.getContratosCards(null, this.scope.selected()?.id)); }
  loadTramite():       void { this.load(this.enTramite,     this.tramitacion.getIncidencias(), r => r.length); }
  loadImpagadas():     void { this.load(this.impagadas,     this.ee.getInvoicesKpis()); }
  loadLiquidaciones(): void { this.load(this.liquidaciones, this.ee.getLiquidacionesKpis()); }
  loadAltasBajas():    void { this.load(this.altasBajas,    this.ee.getAltasBajas('meses'), r => r.points ?? []); }
  loadPorTipo():       void { this.load(this.porTipo,       this.ee.getServicesKpis(), r => r.contratos?.segments ?? []); }

  /** 403 = el rol no tiene ese dato: el bloque se oculta en vez de mostrar un error. */
  private load<R, T>(target: ReturnType<typeof signal<Block<T>>>, src: Observable<R>, map: (r: R) => T = r => r as unknown as T): void {
    target.set({ state: 'loading', data: null });
    src.subscribe({
      next: r => target.set({ state: 'ok', data: map(r) }),
      error: (e: { status?: number }) => target.set({ state: e?.status === 403 ? 'hidden' : 'error', data: null }),
    });
  }

  // ── Barras agrupadas: altas, bajas y renovaciones por mes (últimos 12 meses) ──
  /** Mes bajo el ratón o con foco (tooltip). */
  readonly hover = signal<number | null>(null);

  /** Renovaciones solo si el backend las da en algún mes (si no, la serie no aparece). */
  readonly hasRenov = computed(() => (this.altasBajas().data ?? []).some(p => (p.renovaciones ?? 0) > 0));

  readonly bars = computed(() => {
    const pts = (this.altasBajas().data ?? []).slice(-12);
    const renov = this.hasRenov();
    const keys: { key: 'altas' | 'bajas' | 'renovaciones'; label: string; color: string }[] = [
      // Mismo color que el concepto en el resto de la página (ver --estado-* en styles.css).
      { key: 'altas', label: 'Altas', color: ESTADO_TONE.activos },
      { key: 'bajas', label: 'Bajas', color: ESTADO_TONE.bajas },
      ...(renov ? [{ key: 'renovaciones' as const, label: 'Renovaciones', color: 'var(--serie-renovaciones)' }] : []),
    ];
    const rawMax = Math.max(1, ...pts.flatMap(p => keys.map(k => p[k.key] ?? 0)));
    const step = niceStep(rawMax / 4);
    const max = Math.ceil(rawMax / step) * step;
    const axisH = 34, W = this.chartW(), H = Math.min(340, Math.max(170, this.chartH() - axisH)), left = 40;
    const slot = (W - left) / Math.max(1, pts.length);
    // Barras finas con hueco de 2 px entre ellas y aire entre meses.
    const group = Math.min(slot * 0.72, 66), gap = 2;
    const bw = Math.max(3, (group - gap * (keys.length - 1)) / keys.length);
    const everyOther = slot < 34;
    const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => ({ y: H - (i * step / max) * H, label: nf.format(i * step) }));
    return {
      W, H, axisH, left, ticks, series: keys, slot,
      items: pts.map((p, i) => {
        const x0 = left + i * slot + (slot - group) / 2;
        const m = parseMes(p);
        const showYear = i === 0 || m.mes === 'ene';
        return {
          label: m.largo, mes: m.mes, anio: showYear ? m.anio : '', showMes: !everyOther || i % 2 === pts.length % 2 || showYear,
          cx: left + i * slot + slot / 2, x: left + i * slot,
          rects: keys.map((k, j) => {
            const v = p[k.key] ?? 0, h = Math.max(v > 0 ? 2 : 0, (v / max) * H);
            const x = x0 + j * (bw + gap), y = H - h, r = Math.min(3, bw / 2, h);
            // Solo las esquinas de arriba redondeadas: la barra arranca recta en la base.
            const d = h <= 0 ? '' : `M${x} ${H}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + bw - r}Q${x + bw} ${y} ${x + bw} ${y + r}V${H}Z`;
            return { key: k.key, label: k.label, color: k.color, value: v, d };
          }),
        };
      }),
    };
  });

  /** Totales de los 12 meses para la cabecera del gráfico. */
  readonly totals = computed(() => {
    const pts = (this.altasBajas().data ?? []).slice(-12);
    const sum = (k: 'altas' | 'bajas' | 'renovaciones') => pts.reduce((a, p) => a + (p[k] ?? 0), 0);
    return { altas: sum('altas'), bajas: sum('bajas'), renovaciones: sum('renovaciones'), last: pts.at(-1) ?? null };
  });

  // ── Donut: contratos por tipo (paleta del portal en orden fijo) ─────────────
  readonly donut = computed(() => {
    const segs = (this.porTipo().data ?? []).filter(s => s.value > 0).sort((a, b) => b.value - a.value);
    const total = segs.reduce((a, s) => a + s.value, 0);
    if (!total) return { total: 0, arcs: [] as { d: string; color: string; label: string; pct: number; value: number }[] };
    const R = 86, r = 62, c = 100, pad = segs.length > 1 ? 0.012 : 0;
    let a0 = -Math.PI / 2;
    // Porcentajes por mayor resto: siempre suman 100.
    const raw = segs.map(s => (s.value / total) * 100);
    const pcts = raw.map(Math.floor);
    raw.map((v, i) => ({ i, rest: v - pcts[i] })).sort((a, b) => b.rest - a.rest)
      .slice(0, 100 - pcts.reduce((a, v) => a + v, 0)).forEach(({ i }) => pcts[i]++);
    const arcs = segs.map((s, i) => {
      const frac = s.value / total;
      const span = frac * 2 * Math.PI;
      // El hueco nunca supera un cuarto de la porción: las muy pequeñas no se invierten.
      const gap = Math.min(pad, span / 4);
      const s0 = a0 + gap, s1 = a0 + span - gap - (frac === 1 ? 0.0001 : 0);
      const large = s1 - s0 > Math.PI ? 1 : 0;
      const p = (rad: number, ang: number) => `${(c + rad * Math.cos(ang)).toFixed(2)} ${(c + rad * Math.sin(ang)).toFixed(2)}`;
      const d = `M${p(R, s0)}A${R} ${R} 0 ${large} 1 ${p(R, s1)}L${p(r, s1)}A${r} ${r} 0 ${large} 0 ${p(r, s0)}Z`;
      a0 += span;
      const t = TIPO.find(x => x.match.test(s.label));
      return { d, color: t?.tone ?? `var(--series-${(i % 8) + 1})`, label: t?.label ?? s.label, value: s.value, pct: pcts[i] };
    });
    return { total, arcs };
  });

  readonly donutLabel = computed(() =>
    'Contratos por tipo: ' + this.donut().arcs.map(a => `${a.label} ${nf.format(a.value)} (${a.pct} %)`).join(', '));

  eur(n: number | null | undefined): string {
    return n == null ? '—' : eurf.format(n);
  }

  fmt(n: number | null | undefined): string {
    return n == null ? '—' : nf.format(n);
  }
}
