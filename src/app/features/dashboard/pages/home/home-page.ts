import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DashStatsService } from '../../../../core/services/dash-stats.service';
import { ThemeService } from '../../../../core/services/theme.service';
import { BrandModulesService } from '../../../../core/services/brand-modules.service';
import { ContratoClienteRow } from '../../../../core/models/contrato.model';
import { NavSectionsService } from '../../../../layout/nav-sections.service';
import { NcAreaComponent, NcBarsComponent, NcGaugeComponent } from '../../../../shared/ui/charts/noche-charts';
import { fmtDayShort, fmtInt, nfDec1 } from '../../../../core/helpers/format';
import { TablistDirective } from '../../../../shared/ui/tablist/tablist';

const DAY = 86_400_000;
const CONTRACTS_URL = '/dashboard/contratos/contratos';
const RESUMEN_URL = '/dashboard/resumen';
/** Estados de un contrato que aún no está activo ni de baja. */
const CURSO = new Set(['PREVIO', 'PARA_ESTUDIO', 'PARA_FIRMA', 'PARA_TRAMITAR', 'CONFIRMADO', 'VALIDO']);

const est = (r: ContratoClienteRow) => (r.EstadoResumen ?? '').toUpperCase();
const created = (r: ContratoClienteRow) => (r.FechaCreacion ? new Date(r.FechaCreacion).getTime() : NaN);
const isBaja = (r: ContratoClienteRow) => est(r).includes('BAJA');
/** Fecha de la baja: fin del contrato o, si no la tiene, su último movimiento. */
const bajaAt = (r: ContratoClienteRow) => { const v = r.FechaFin ?? r.UltimoMovimiento; return v ? new Date(v).getTime() : NaN; };
const kwhOf = (r: ContratoClienteRow) => r.ConsumoTotal || 0;
const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** Variación en % frente al periodo anterior (100 si antes no había nada). */
const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : a ? 100 : 0);

// es-ES no separa los miles en números de 4 cifras (1638); 'always' da 1.638.
const nf1 = nfDec1;

type GrafId = 'consumo' | 'neto';
type MedId = 'estados' | 'firma' | 'energia' | 'tarifas' | 'renov';
const GRAFS: { id: GrafId; l: string }[] = [
  { id: 'consumo', l: 'Altas y bajas' }, { id: 'neto', l: 'Crecimiento neto' },
];
/** Orden del medidor acordado con negocio (18-12-2026). */
const MEDS: { id: MedId; l: string }[] = [
  { id: 'estados', l: 'Estados' }, { id: 'firma', l: 'Firma' }, { id: 'energia', l: 'Luz y gas' },
  { id: 'tarifas', l: 'Tarifas' }, { id: 'renov', l: 'Renovaciones' },
];

/** Colores del medidor, los del prototipo (panel-noche.ts), iguales en claro y en oscuro: con significado
 *  donde lo hay (verde bien, ámbar pendiente, rojo mal) y distintos por categoría en el resto. En
 *  hexadecimal porque el medidor es un canvas, que no lee variables CSS. */
type ColKey = 'verde' | 'ambar' | 'naranja' | 'rojo' | 'azul' | 'violeta' | 'turquesa' | 'gris' | 'luz';
const MED_COL: Record<ColKey, string> = { verde: '#22C55E', ambar: '#F59E0B', naranja: '#F97316', rojo: '#EF4444', azul: '#3B82F6', violeta: '#8B5CF6', turquesa: '#14B8A6', gris: '#71717A', luz: '#FACC15' };
const COL_POR: Record<string, ColKey> = {
  Luz: 'luz', Gas: 'azul',
  Activos: 'verde', 'En curso': 'ambar', Bajas: 'rojo',
  Firmados: 'verde', Pendientes: 'ambar', Caducados: 'rojo', Cancelados: 'gris',
  'En 30 días': 'rojo', 'De 31 a 60 días': 'naranja', 'De 61 a 90 días': 'ambar', 'Más adelante': 'gris',
  Otros: 'gris', Otras: 'gris', 'Sin tarifa': 'gris',
};
const COL_SERIE: ColKey[] = ['azul', 'violeta', 'turquesa', 'ambar'];

interface MedPart { l: string; n: number; pct: number; k: ColKey }

/**
 * Panel de control (Inicio) con el diseño «noche»: tres cifras, gráfica de altas y bajas, resumen,
 * estado de la cartera, «Requiere atención», medidor y altas diarias. Todo sale de la cartera que
 * carga DashStatsService (compartida con Contratos); el periodo lo elige la barra superior.
 * Sin el módulo de Contratos (rol o marca blanca) no se pide nada y se muestra un estado vacío.
 */
@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet, NcAreaComponent, NcBarsComponent, NcGaugeComponent, TablistDirective],
  templateUrl: './home-page.html',
  styleUrl: './home-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage {
  readonly stats = inject(DashStatsService);
  private readonly nav = inject(NavSectionsService);
  private readonly theme = inject(ThemeService);
  private readonly brand = inject(BrandModulesService);

  readonly contractsUrl = CONTRACTS_URL;
  readonly resumenUrl = RESUMEN_URL;

  /** El menú ya aplica rol, tenant y módulos de la marca: si no hay Contratos, el Panel no tiene datos. */
  readonly hasContracts = computed(() => this.nav.allows(CONTRACTS_URL));
  readonly hasResumen = computed(() => this.nav.allows(RESUMEN_URL));

  readonly loading = computed(() => this.stats.rows() === null);
  readonly days = this.stats.days;
  private readonly rows = computed(() => this.stats.rows() ?? []);

  /** Isotipo de Apolo en el centro del medidor (no en otros tenants ni en marcas blancas). */
  readonly iso = computed(() => (this.nav.isApolo && this.brand.brandId() === null
    ? (this.theme.isDark() ? '/apolo/isotipo_blanco.svg' : '/apolo/Isotipo_Oscuro.svg')
    : null));

  constructor() {
    // La cartera se pide solo cuando el menú confirma que el usuario tiene Contratos.
    effect(() => { if (this.hasContracts()) this.stats.ensure(); });
  }

  retry(): void { this.stats.load(); }

  f(n: number): string { return fmtInt(n); }
  p1(n: number): string { return `${nf1.format(Math.abs(n))} %`; }
  abs1(n: number): string { return nf1.format(Math.abs(n)); }

  /** Días del periodo (de más antiguo a hoy) y ventanas actual / anterior. */
  readonly serie = computed(() => {
    const P = this.days(), today = startOfDay(Date.now());
    const dates = Array.from({ length: P }, (_, i) => new Date(today - (P - 1 - i) * DAY));
    return { dates, from: today - (P - 1) * DAY, prevFrom: today - (2 * P - 1) * DAY };
  });

  private win(from: number, to: number): ContratoClienteRow[] {
    return this.rows().filter(r => { const t = created(r); return t >= from && t < to; });
  }
  private readonly cur = computed(() => { const s = this.serie(); return this.win(s.from, Date.now() + DAY); });
  private readonly prev = computed(() => { const s = this.serie(); return this.win(s.prevFrom, s.from); });

  /**
   * Cifras de arriba: contratos activos este mes, su consumo y el consumo medio por contrato del periodo.
   * «Activo este mes» = estado ACTIVO cuyo suministro empezó (FechaInicio) en el mes en curso.
   */
  readonly kpis = computed(() => {
    const rs = this.rows(), now = new Date();
    const m0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime(), m1 = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
    const p0 = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    const ini = (r: ContratoClienteRow) => (r.FechaInicio ? new Date(r.FechaInicio).getTime() : NaN);
    const act = (a: number, b: number) => rs.filter(r => est(r) === 'ACTIVO' && ini(r) >= a && ini(r) < b);
    const ac = act(m0, m1), ap = act(p0, m0);
    const kwh = (x: ContratoClienteRow[]) => x.reduce((a, r) => a + kwhOf(r), 0);
    const media = (x: ContratoClienteRow[]) => (x.length ? kwh(x) / x.length : 0);
    const mc = media(this.cur()), mp = media(this.prev());
    return [
      { l: 'Contratos activos este mes', v: this.f(ac.length), d: pct(ac.length, ap.length), vs: 'frente al mes anterior' },
      { l: 'Consumo activo este mes', v: `${nf1.format(kwh(ac) / 1000)} MWh`, d: pct(kwh(ac), kwh(ap)), vs: 'frente al mes anterior' },
      { l: 'Consumo medio por contrato', v: `${this.f(mc)} kWh`, d: pct(mc, mp), vs: `frente a los ${this.days()} días anteriores` },
    ];
  });

  /* ── Gráfica grande: pestañas en memoria ── */
  readonly grafs = GRAFS;
  readonly grafId = signal<GrafId>('consumo');

  /** Suma acumulada al cierre de cada día del periodo de los sucesos [fecha, valor] que caen dentro. */
  private accIn(ev: (readonly [number, number])[]): number[] {
    const { dates, from } = this.serie();
    const e = ev.filter(([t]) => !isNaN(t) && t >= from).sort((a, b) => a[0] - b[0]);
    let i = 0, a = 0;
    return dates.map(d => { const end = d.getTime() + DAY; while (i < e.length && e[i][0] < end) a += e[i++][1]; return a; });
  }

  readonly graf = computed(() => {
    const rs = this.rows(), P = this.days();
    const { from, prevFrom } = this.serie();
    const last = (v: number[]) => v[v.length - 1] ?? 0;
    const inWin = (t: number) => t >= prevFrom && t < from;
    const bajasPrev = rs.filter(r => isBaja(r) && inWin(bajaAt(r)));
    const altasPrev = rs.filter(r => inWin(created(r)));
    const vs = `frente a los ${P} días anteriores`;
    if (this.grafId() === 'consumo') {
      const v1 = this.accIn(rs.map(r => [created(r), kwhOf(r)] as const)).map(x => x / 1000);
      const v2 = this.accIn(rs.filter(isBaja).map(r => [bajaAt(r), kwhOf(r)] as const)).map(x => x / 1000);
      const net = last(v1) - last(v2);
      const prevNet = (altasPrev.reduce((x, r) => x + kwhOf(r), 0) - bajasPrev.reduce((x, r) => x + kwhOf(r), 0)) / 1000;
      return { v1, v2, unit: ' MWh', big: `${this.f(net)} MWh`,
        sub: `Aumento neto de la cartera por consumo: ${this.f(last(v1))} MWh de altas y ${this.f(last(v2))} MWh de bajas`, d: pct(net, prevNet), vs };
    }
    const v1 = this.accIn(rs.map(r => [created(r), 1] as const));
    const v2 = this.accIn(rs.filter(isBaja).map(r => [bajaAt(r), 1] as const));
    const net = last(v1) - last(v2), prevNet = altasPrev.length - bajasPrev.length;
    return { v1, v2, unit: '', big: `${net >= 0 ? '+' : ''}${this.f(net)}`,
      sub: `Contratos netos: ${this.f(last(v1))} altas y ${this.f(last(v2))} bajas`, d: pct(net, prevNet), vs };
  });

  /** Altas (contratos) por día del periodo, hasta hoy. */
  readonly altas = computed(() => {
    const { dates, from } = this.serie();
    const series = dates.map(() => 0);
    for (const r of this.cur()) { const i = Math.floor((startOfDay(created(r)) - from) / DAY); if (i >= 0 && i < series.length) series[i]++; }
    const iMax = series.reduce((b, v, i) => (v > series[b] ? i : b), 0);
    const n = this.cur().length;
    return { series, n, d: pct(n, this.prev().length), max: series[iMax] ?? 0,
      maxDay: dates[iMax] ? fmtDayShort(dates[iMax]) : '' };
  });

  /** Barra de «Estado de la cartera»: activos, en curso y el resto. */
  readonly estados = computed(() => {
    const rs = this.rows(), total = rs.length;
    const act = rs.filter(r => est(r) === 'ACTIVO').length, curso = rs.filter(r => CURSO.has(est(r))).length, otro = total - act - curso;
    const pc = (n: number) => (total ? Math.round((n / total) * 100) : 0);
    const parts = [
      { l: 'Activos', n: act, pct: pc(act), c: 'var(--hp-seg1)' },
      { l: 'En curso', n: curso, pct: pc(curso), c: 'var(--hp-seg2)' },
      { l: 'Otros', n: otro, pct: pc(otro), c: 'var(--hp-seg3)' },
    ];
    return { total, parts, label: `Estado de la cartera: ${parts.map(p => `${p.l} ${p.pct} %`).join(', ')}` };
  });

  /* ── Medidor: pestañas en memoria ── */
  readonly meds = MEDS;
  readonly medId = signal<MedId>('estados');
  readonly medName = computed(() => MEDS.find(m => m.id === this.medId())?.l ?? '');
  readonly medColors = computed(() => this.med().parts.map(p => MED_COL[p.k]));
  stepMed(d: number): void {
    const i = MEDS.findIndex(m => m.id === this.medId());
    this.medId.set(MEDS[(i + d + MEDS.length) % MEDS.length].id);
  }

  readonly consumo = computed(() => {
    let luz = 0, gas = 0;
    for (const r of this.rows()) { if ((r.TipoEnergia ?? 'luz') === 'gas') gas += kwhOf(r); else luz += kwhOf(r); }
    return { luz, gas, mwh: (luz + gas) / 1000 };
  });

  readonly med = computed(() => {
    const rs = this.rows();
    /** Reparte en tramos; con top > 0 deja los top mayores y junta el resto en «Otras». */
    const split = (m: Map<string, number>, top = 0, otros = 'Otros', keep = false) => {
      let e = [...m.entries()].filter(([, n]) => n > 0);
      if (!keep) e.sort((a, b) => b[1] - a[1]);
      if (top && e.length > top + 1) e = [...e.slice(0, top), [otros, e.slice(top).reduce((a, [, n]) => a + n, 0)]];
      const t = e.reduce((a, [, n]) => a + n, 0) || 1;
      let used = 0, j = 0;
      const parts: MedPart[] = e.map(([l, n], i) => {
        const p = i === e.length - 1 ? Math.max(0, 100 - used) : Math.round((n / t) * 100);
        used += p;
        return { l, n, pct: p, k: COL_POR[l] ?? COL_SERIE[j++ % COL_SERIE.length] };
      });
      return { parts, shares: e.map(([, n]) => n / t) };
    };
    const count = <T,>(xs: T[], key: (x: T) => string) => { const m = new Map<string, number>(); for (const x of xs) m.set(key(x), (m.get(key(x)) ?? 0) + 1); return m; };
    const ordered = (m: Map<string, number>, ls: string[]) => new Map(ls.map(l => [l, m.get(l) ?? 0] as const));
    switch (this.medId()) {
      case 'estados': {
        const k = (r: ContratoClienteRow) => (est(r) === 'ACTIVO' ? 'Activos' : CURSO.has(est(r)) ? 'En curso' : isBaja(r) ? 'Bajas' : 'Otros');
        return { label: 'Contratos', value: this.f(rs.length), ...split(ordered(count(rs, k), ['Activos', 'En curso', 'Bajas', 'Otros'])), url: CONTRACTS_URL };
      }
      case 'firma': {
        const env = rs.filter(r => r.EstadoFirma);
        const lab: Record<string, string> = { firmado: 'Firmados', pendiente: 'Pendientes', expirado: 'Caducados', cancelado: 'Cancelados' };
        const m = count(env, r => lab[r.EstadoFirma!] ?? 'Otros');
        return { label: 'Enviados a firma', value: this.f(env.length), ...split(ordered(m, ['Firmados', 'Pendientes', 'Caducados', 'Cancelados'])), url: CONTRACTS_URL };
      }
      case 'tarifas': {
        const porCliente = new Map<number, string>();
        for (const r of rs) if (!porCliente.has(r.IdCliente) || r.Tarifa) porCliente.set(r.IdCliente, r.Tarifa?.trim() || 'Sin tarifa');
        return { label: 'Clientes', value: this.f(porCliente.size), ...split(count([...porCliente.values()], t => t), 3, 'Otras'), url: CONTRACTS_URL };
      }
      case 'renov': {
        const now = Date.now();
        const k = (r: ContratoClienteRow) => {
          const t = r.ProximoVencimiento ? new Date(r.ProximoVencimiento).getTime() : NaN;
          if (isNaN(t) || t < now) return '';
          const d = (t - now) / DAY;
          return d <= 30 ? 'En 30 días' : d <= 60 ? 'De 31 a 60 días' : d <= 90 ? 'De 61 a 90 días' : 'Más adelante';
        };
        const m = count(rs.filter(r => k(r)), k);
        const n = (m.get('En 30 días') ?? 0) + (m.get('De 31 a 60 días') ?? 0) + (m.get('De 61 a 90 días') ?? 0);
        return { label: 'Renuevan en 90 días', value: this.f(n), ...split(ordered(m, ['En 30 días', 'De 31 a 60 días', 'De 61 a 90 días', 'Más adelante']), 0, '', true), url: CONTRACTS_URL };
      }
      default: {
        const c = this.consumo();
        return { label: 'Consumo anual', value: `${this.f(c.mwh)} MWh`, ...split(new Map([['Luz', c.luz], ['Gas', c.gas]])),
          url: this.hasResumen() ? RESUMEN_URL : CONTRACTS_URL };
      }
    }
  });

  /**
   * «Requiere atención»: cada fila lleva a Contratos con el filtro que acepta la página
   * (?estado=, ?firma= y ?tramitacion=1 abre el panel de incidencias). Las cifras salen de DashStatsService.
   */
  readonly attn = computed(() => {
    const c = this.stats.counts();
    return [
      { d: 'M4 6.5h16v11H4zM4 10h16', l: 'Firmas caducadas', n: c?.caducadas ?? 0, qp: { firma: 'expirado' } },
      { d: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l2.5 2', l: 'Pendientes de firma', n: c?.porFirmar ?? 0, qp: { estado: 'para_firma', firma: 'pendiente' } },
      { d: 'M6 20V4m0 1h11l-2.5 3.5L17 12H6', l: 'Para tramitar', n: c?.tramitar ?? 0, qp: { estado: 'para_tramitar' } },
      { d: 'M12 4 2.8 19.5h18.4zM12 10v4M12 17h.01', l: 'Incidencias abiertas', n: c?.incidencias ?? 0, qp: { tramitacion: '1' } },
      { d: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4', l: 'Próximas renovaciones', n: c?.renovaciones ?? 0, qp: null },
    ];
  });

  setGraf = (id: GrafId) => this.grafId.set(id);
  setMed = (id: MedId) => this.medId.set(id);
}
