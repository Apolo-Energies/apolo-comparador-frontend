import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DashStatsService } from '../../../../core/services/dash-stats.service';
import { ContratoClienteRow } from '../../../../core/models/contrato.model';
import { NcAreaComponent, NcBarsComponent, NcGaugeComponent } from './noche-charts';

const DAY = 86400000;
const CURSO = new Set(['PREVIO', 'PARA_ESTUDIO', 'PARA_FIRMA', 'PARA_TRAMITAR', 'CONFIRMADO', 'VALIDO']);
const est = (r: ContratoClienteRow) => (r.EstadoResumen ?? '').toUpperCase();
const created = (r: ContratoClienteRow) => (r.FechaCreacion ? new Date(r.FechaCreacion).getTime() : NaN);
const nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
const nf1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : a ? 100 : 0);
const isBaja = (r: ContratoClienteRow) => est(r).includes('BAJA');
/** Fecha de la baja: fin del contrato o, si no la tiene, su último movimiento. */
const bajaAt = (r: ContratoClienteRow) => { const v = r.FechaFin ?? r.UltimoMovimiento; return v ? new Date(v).getTime() : NaN; };
const kwhOf = (r: ContratoClienteRow) => r.ConsumoTotal || 0;
type GrafId = 'consumo' | 'neto';
const GRAF_KEY = 'apolo-panel-grafica';
type MedId = 'energia' | 'estados' | 'tarifas' | 'firma' | 'colab' | 'renov';
const MED_KEY = 'apolo-panel-medidor';
/** Colores del medidor: con significado donde lo hay (verde bien, ámbar pendiente, rojo mal) y distintos por categoría en el resto. */
const COL = { verde: '#22C55E', ambar: '#F59E0B', naranja: '#F97316', rojo: '#EF4444', azul: '#3B82F6', violeta: '#8B5CF6', turquesa: '#14B8A6', gris: '#71717A', luz: '#FACC15' };
const COL_POR: Record<string, string> = {
  Luz: COL.luz, Gas: COL.azul,
  Activos: COL.verde, 'En curso': COL.ambar, Bajas: COL.rojo,
  Firmados: COL.verde, Pendientes: COL.ambar, Caducados: COL.rojo, Cancelados: COL.gris,
  'En 30 días': COL.rojo, 'De 31 a 60 días': COL.naranja, 'De 61 a 90 días': COL.ambar, 'Más adelante': COL.gris,
  Otros: COL.gris, Otras: COL.gris, Resto: COL.gris, 'Sin tarifa': COL.gris, 'Sin colaborador': COL.gris,
};
const COL_SERIE = [COL.azul, COL.violeta, COL.turquesa, COL.ambar];
const MEDS: { id: MedId; l: string }[] = [
  { id: 'energia', l: 'Luz y gas' }, { id: 'estados', l: 'Estados' }, { id: 'tarifas', l: 'Tarifas' },
  { id: 'firma', l: 'Firma' }, { id: 'colab', l: 'Colaboradores' }, { id: 'renov', l: 'Renovaciones' },
];
const GRAFS: { id: GrafId; l: string }[] = [
  { id: 'consumo', l: 'Altas y bajas' }, { id: 'neto', l: 'Crecimiento neto' },
];
const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/**
 * Panel de control con la estructura del vídeo de referencia (18-12-2026): rejilla con líneas finas,
 * tres cifras arriba, gran gráfica de área, medidor de rayitas a la derecha, clientes activos, resumen
 * en una frase, barra por estados, ficha del último contrato, barras diarias y «Requiere atención».
 */
@Component({
  selector: 'app-panel-noche',
  standalone: true,
  imports: [RouterLink, NcAreaComponent, NcBarsComponent, NcGaugeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="np" [class.is-loading]="loading()">
      <div class="np-main">
        <!-- Tres cifras -->
        <section class="np-kpis">
          @for (k of kpis(); track k.l) {
            <div class="np-kpi">
              <p class="np-lbl">{{ k.l }}</p>
              <p class="np-num">{{ k.v }}</p>
              <p class="np-delta"><i [class.is-down]="k.d < 0" aria-hidden="true"><svg viewBox="0 0 24 24"><path [attr.d]="k.d < 0 ? 'M12 6v12m-5-5 5 5 5-5' : 'M12 18V6m-5 5 5-5 5 5'"/></svg></i><b [class.is-down]="k.d < 0">{{ p1(k.d) }}</b> {{ k.vs }}</p>
            </div>
          }
        </section>

        <!-- Gran gráfica de área -->
        <section class="np-cell np-area">
          <div class="np-head">
            <div>
              <p class="np-big">{{ graf().big }}</p>
              <p class="np-sub">{{ graf().sub }}</p>
              <p class="np-delta np-delta--l"><i [class.is-down]="graf().d < 0" aria-hidden="true"><svg viewBox="0 0 24 24"><path [attr.d]="graf().d < 0 ? 'M12 6v12m-5-5 5 5 5-5' : 'M12 18V6m-5 5 5-5 5 5'"/></svg></i><b [class.is-down]="graf().d < 0">{{ p1(graf().d) }}</b> {{ graf().vs }}</p>
            </div>
            <div class="np-gright">
              <div class="np-seg" role="tablist" aria-label="Versión de la gráfica">
                @for (o of grafs; track o.id) {
                  <button type="button" role="tab" [attr.aria-selected]="grafId() === o.id" [class.is-on]="grafId() === o.id" (click)="setGraf(o.id)">{{ o.l }}</button>
                }
              </div>
              @if (graf().v2) {
                <p class="np-legend"><span><i class="np-lg1"></i>{{ graf().n1 }}</span><span><i class="np-lg2" [class.is-down]="graf().k2 === 'down'"></i>{{ graf().n2 }}</span></p>
              }
            </div>
          </div>
          <app-nc-area [dates]="serie().dates" [values]="graf().v1" [name]="graf().n1" [values2]="graf().v2" [name2]="graf().n2" [kind2]="graf().k2" [unit]="graf().unit" [h]="250" />
        </section>

        <!-- Resumen en una frase + estado de la cartera -->
        <section class="np-row2">
          <div class="np-cell np-insight">
            <div class="np-cellhead">
              <span class="np-tag"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>Resumen</span>
              <a class="np-link" routerLink="/dashboard/resumen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 18.5V6.5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9z"/></svg>Ver resumen</a>
            </div>
            <p class="np-sentence">Las altas {{ altas().d >= 0 ? 'han subido' : 'han bajado' }} un <b>{{ nf1(abs(altas().d)) }} % en estos {{ days() }} días</b> frente al periodo anterior.</p>
          </div>
          <div class="np-cell np-budget">
            <div class="np-cellhead">
              <div><p class="np-lbl">Estado de la cartera</p><p class="np-num">{{ f(estados().total) }} <small>contratos</small></p></div>
              <a class="np-link" routerLink="/dashboard/contratos/contratos"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></svg>Ver contratos</a>
            </div>
            <div class="np-seg">
              @for (s of estados().parts; track s.l) {
                <div class="np-seg__p" [style.flex-grow]="s.n || 0.0001">
                  <span class="np-seg__pct">{{ s.pct }} %</span>
                  <i class="np-seg__bar" [style.background]="s.c"></i>
                </div>
              }
            </div>
            <ul class="np-legend">
              @for (s of estados().parts; track s.l) { <li><i [style.background]="s.c"></i>{{ s.l }}</li> }
            </ul>
          </div>
        </section>

        <!-- Barras diarias -->
        <section class="np-cell np-barsec">
          <div class="np-head">
            <div><p class="np-big">{{ f(altas().n) }}</p><p class="np-sub">Altas en los últimos {{ days() }} días</p></div>
            <div class="np-peak">
              <p>Máximo <b>{{ f(altas().max) }}</b> el <b>{{ altas().maxDay }}</b></p>
              <p class="np-delta np-delta--r"><i [class.is-down]="altas().d < 0" aria-hidden="true"><svg viewBox="0 0 24 24"><path [attr.d]="altas().d < 0 ? 'M12 6v12m-5-5 5 5 5-5' : 'M12 18V6m-5 5 5-5 5 5'"/></svg></i><b [class.is-down]="altas().d < 0">{{ p1(altas().d) }}</b> frente a los {{ days() }} días anteriores</p>
            </div>
          </div>
          <app-nc-bars [dates]="serie().dates" [values]="altas().series" name="Altas" [h]="250" />
        </section>
      </div>

      <aside class="np-side">
        <!-- Requiere atención -->
        <section class="np-cell np-attn">
          <p class="np-lbl">Requiere atención</p>
          <ul>
            @for (a of attn(); track a.l) {
              <li>
                <a [routerLink]="a.url" [queryParams]="a.qp">
                  <svg class="np-attn__ic" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="a.d"/></svg>
                  <span class="np-attn__t">{{ a.l }}</span>
                  <b class="np-count">{{ f(a.n) }}</b>
                  <svg class="np-attn__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
                </a>
              </li>
            }
          </ul>
        </section>
        <!-- Medidor con varias versiones -->
        <section class="np-cell np-gauge">
          <div class="np-gnav">
            <button type="button" class="np-gnav__b" aria-label="Versión anterior" (click)="stepMed(-1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button>
            <div class="np-gnav__m">
              <p class="np-gnav__t" aria-live="polite">{{ medName() }}</p>
              <p class="np-gnav__dots" role="tablist" aria-label="Qué muestra el medidor">
                @for (o of meds; track o.id) { <button type="button" role="tab" [attr.aria-label]="o.l" [attr.aria-selected]="medId() === o.id" [class.is-on]="medId() === o.id" (click)="setMed(o.id)"></button> }
              </p>
            </div>
            <button type="button" class="np-gnav__b" aria-label="Versión siguiente" (click)="stepMed(1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
          </div>
          <app-nc-gauge [value]="1" [parts]="med().shares" [colors]="medColors()" [size]="230">
            <div class="np-gauge__c">
              <span class="np-gauge__ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="med().icon"/></svg></span>
              <p class="np-sub">{{ med().label }}</p>
              <p class="np-gauge__v">{{ med().value }}</p>
            </div>
          </app-nc-gauge>
          <ul class="np-gleg">
            @for (p of med().parts; track p.l; let i = $index) {
              <li><i [style.background]="p.c"></i><u>{{ p.l }}</u><b>{{ p.pct }} %</b></li>
            }
          </ul>
          <a class="np-btn" [routerLink]="med().url">Ver detalle<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg></a>
        </section>

        <!-- Clientes activos con barra de rayitas -->
        <section class="np-cell np-active">
          <p class="np-lbl">Clientes activos</p>
          <p class="np-num">{{ f(clientes().act) }}</p>
          <div class="np-ticks" [style.--p]="clientes().pct + '%'"><span>{{ clientes().pct }} %</span></div>
          <ul class="np-legend"><li><i class="is-on"></i><u>Activos</u></li><li><i></i><u>Resto</u></li></ul>
        </section>

        <!-- Ficha del último contrato -->
        <section class="np-cell np-detail">
          <p class="np-lbl">Último contrato</p>
          @if (ultimo(); as u) {
            <dl>
              <div><dt>Fecha:</dt><dd>{{ u.fecha }}</dd></div>
              <div><dt>Cliente:</dt><dd>{{ u.cliente }}</dd></div>
              <div><dt>CUPS:</dt><dd>•••• {{ u.cups }}</dd></div>
              <div><dt>Estado:</dt><dd><span class="np-chip">{{ u.estado }}</span></dd></div>
            </dl>
            <a class="np-btn" routerLink="/dashboard/contratos/contratos">Ver detalle<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg></a>
          } @else {
            <p class="np-empty">{{ loading() ? 'Cargando…' : 'Aún no hay contratos.' }}</p>
          }
        </section>

      </aside>
    </div>
  `,
})
export class PanelNocheComponent {
  private readonly stats = inject(DashStatsService);
  constructor() { this.stats.ensure(); }

  readonly loading = computed(() => this.stats.rows() === null);
  readonly days = computed(() => this.stats.days());
  private readonly rows = computed(() => this.stats.rows() ?? []);

  f(n: number): string { return nf.format(Math.round(n)); }
  nf1(n: number): string { return nf1.format(n); }
  abs(n: number): number { return Math.abs(n); }
  p1(n: number): string { return `${nf1.format(Math.abs(n))} %`; }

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
   * Tres cifras de arriba (Javi, 18-12-2026): contratos activos este mes, su consumo y el consumo medio
   * por contrato del periodo. «Activo este mes» = contrato en estado ACTIVO cuyo suministro empezó
   * (FechaInicio) en el mes en curso; se compara con el mes anterior.
   */
  readonly kpis = computed(() => {
    const rs = this.rows(), now = new Date();
    const m0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime(), m1 = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
    const p0 = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    const ini = (r: ContratoClienteRow) => (r.FechaInicio ? new Date(r.FechaInicio).getTime() : NaN);
    const act = (a: number, b: number) => rs.filter(r => est(r) === 'ACTIVO' && ini(r) >= a && ini(r) < b);
    const ac = act(m0, m1), ap = act(p0, m0);
    const kwh = (x: ContratoClienteRow[]) => x.reduce((a, r) => a + (r.ConsumoTotal || 0), 0);
    const media = (x: ContratoClienteRow[]) => (x.length ? kwh(x) / x.length : 0);
    const c = this.cur(), p = this.prev(), mc = media(c), mp = media(p);
    const mwh = (v: number) => `${nf1.format(v / 1000)} MWh`;
    return [
      { l: 'Contratos activos este mes', v: this.f(ac.length), d: pct(ac.length, ap.length), vs: 'frente al mes anterior' },
      { l: 'Consumo activo este mes', v: mwh(kwh(ac)), d: pct(kwh(ac), kwh(ap)), vs: 'frente al mes anterior' },
      { l: 'Consumo medio por contrato', v: `${this.f(mc)} kWh`, d: pct(mc, mp), vs: `frente a los ${this.days()} días anteriores` },
    ];
  });

  /* ── Gráfica grande: varias versiones (Javi, 18-12-2026) ── */
  readonly grafs = GRAFS;
  readonly grafId = signal<GrafId>(((): GrafId => { try { const v = localStorage.getItem(GRAF_KEY) as GrafId; return GRAFS.some(g => g.id === v) ? v : 'consumo'; } catch { return 'consumo'; } })());
  setGraf(id: GrafId): void { this.grafId.set(id); try { localStorage.setItem(GRAF_KEY, id); } catch { /* sin almacenamiento */ } }

  /** Suma acumulada al cierre de cada día del periodo de los sucesos [fecha, valor], partiendo de base. */
  private acc(ev: (readonly [number, number])[], base = 0): number[] {
    const { dates } = this.serie();
    const e = ev.filter(([t]) => !isNaN(t)).sort((a, b) => a[0] - b[0]);
    let i = 0, a = base;
    return dates.map(d => { const end = d.getTime() + DAY; while (i < e.length && e[i][0] < end) a += e[i++][1]; return a; });
  }
  /** Lo mismo pero contando solo lo que pasa dentro del periodo (empieza en 0). */
  private accIn(ev: (readonly [number, number])[]): number[] {
    const { from } = this.serie();
    return this.acc(ev.filter(([t]) => t >= from));
  }
  readonly graf = computed(() => {
    const rs = this.rows(), id = this.grafId(), P = this.days();
    const { from, prevFrom } = this.serie();
    const mwh = (v: number[]) => v.map(x => x / 1000);
    const last = (v: number[]) => v[v.length - 1] ?? 0;
    const inWin = (t: number, a: number, b: number) => t >= a && t < b;
    const altasK = (a: number, b: number) => rs.filter(r => inWin(created(r), a, b)).reduce((x, r) => x + kwhOf(r), 0);
    const bajasR = (a: number, b: number) => rs.filter(r => isBaja(r) && inWin(bajaAt(r), a, b));
    const vsP = `frente a los ${P} días anteriores`, enP = `en los últimos ${P} días`;
    const base = { v2: null as number[] | null, n2: '', k2: 'soft' as 'down' | 'soft', unit: ' MWh' };
    switch (id) {
      case 'consumo': {
        const v1 = mwh(this.accIn(rs.map(r => [created(r), kwhOf(r)] as const)));
        const v2 = mwh(this.accIn(rs.filter(isBaja).map(r => [bajaAt(r), kwhOf(r)] as const)));
        const net = last(v1) - last(v2), prevNet = (altasK(prevFrom, from) - bajasR(prevFrom, from).reduce((x, r) => x + kwhOf(r), 0)) / 1000;
        return { ...base, v1, n1: 'Altas', v2, n2: 'Bajas', k2: 'down' as const, big: `${this.f(net)} MWh`, sub: `Aumento neto de la cartera por consumo: ${this.f(last(v1))} MWh de altas y ${this.f(last(v2))} MWh de bajas`, d: pct(net, prevNet), vs: vsP };
      }
      default: {
        const v1 = this.accIn(rs.map(r => [created(r), 1] as const));
        const v2 = this.accIn(rs.filter(isBaja).map(r => [bajaAt(r), 1] as const));
        const net = last(v1) - last(v2), prevNet = rs.filter(r => inWin(created(r), prevFrom, from)).length - bajasR(prevFrom, from).length;
        return { ...base, unit: '', v1, n1: 'Altas', v2, n2: 'Bajas', k2: 'down' as const, big: `${net >= 0 ? '+' : ''}${this.f(net)}`, sub: `Contratos netos: ${this.f(last(v1))} altas y ${this.f(last(v2))} bajas`, d: pct(net, prevNet), vs: vsP };
      }
    }
  });

  /** Altas (contratos) por día del periodo. */
  readonly altas = computed(() => {
    const { dates, from } = this.serie();
    const series = dates.map(() => 0);
    for (const r of this.cur()) { const i = Math.floor((startOfDay(created(r)) - from) / DAY); if (i >= 0 && i < series.length) series[i]++; }
    const iMax = series.reduce((b, v, i) => (v > series[b] ? i : b), 0);
    const n = this.cur().length, p = this.prev().length;
    return { series, n, d: pct(n, p), max: series[iMax] ?? 0, maxDay: dates[iMax] ? new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' }).format(dates[iMax]).replace(/\./g, '') : '' };
  });

  readonly estados = computed(() => {
    const rs = this.rows(), total = rs.length;
    const act = rs.filter(r => est(r) === 'ACTIVO').length, curso = rs.filter(r => CURSO.has(est(r))).length, otro = total - act - curso;
    const pc = (n: number) => (total ? Math.round((n / total) * 100) : 0);
    return { total, parts: [
      { l: 'Activos', n: act, pct: pc(act), c: 'var(--n-seg1)' },
      { l: 'En curso', n: curso, pct: pc(curso), c: 'var(--n-seg2)' },
      { l: 'Otros', n: otro, pct: pc(otro), c: 'var(--n-seg3)' },
    ] };
  });

  /* ── Medidor: varias versiones (Javi, 18-12-2026) ── */
  readonly meds = MEDS;
  readonly medId = signal<MedId>(((): MedId => { try { const v = localStorage.getItem(MED_KEY) as MedId; return MEDS.some(g => g.id === v) ? v : 'energia'; } catch { return 'energia'; } })());
  readonly medColors = computed(() => this.med().parts.map(p => p.c));
  readonly medName = computed(() => MEDS.find(m => m.id === this.medId())?.l ?? '');
  stepMed(d: number): void { const i = MEDS.findIndex(m => m.id === this.medId()); this.setMed(MEDS[(i + d + MEDS.length) % MEDS.length].id); }
  setMed(id: MedId): void { this.medId.set(id); try { localStorage.setItem(MED_KEY, id); } catch { /* sin almacenamiento */ } }

  readonly med = computed(() => {
    const rs = this.rows(), id = this.medId();
    /** Reparte en tramos; con top > 0 deja los top mayores y junta el resto en «Otros». */
    const split = (m: Map<string, number>, top = 0, otros = 'Otros', keep = false) => {
      let e = [...m.entries()].filter(([, n]) => n > 0);
      if (!keep) e.sort((a, b) => b[1] - a[1]);
      if (top && e.length > top + 1) e = [...e.slice(0, top), [otros, e.slice(top).reduce((a, [, n]) => a + n, 0)]];
      const t = e.reduce((a, [, n]) => a + n, 0) || 1;
      let used = 0;
      let j = 0;
      const parts = e.map(([l, n], i) => { const pct = i === e.length - 1 ? Math.max(0, 100 - used) : Math.round((n / t) * 100); used += pct; return { l, n, pct, c: COL_POR[l] ?? COL_SERIE[j++ % COL_SERIE.length] }; });
      return { parts, shares: e.map(([, n]) => n / t) };
    };
    const count = <T,>(xs: T[], key: (x: T) => string, w: (x: T) => number = () => 1) => { const m = new Map<string, number>(); for (const x of xs) m.set(key(x), (m.get(key(x)) ?? 0) + w(x)); return m; };
    const C = '/dashboard/contratos';
    switch (id) {
      case 'estados': {
        const k = (r: ContratoClienteRow) => (est(r) === 'ACTIVO' ? 'Activos' : CURSO.has(est(r)) ? 'En curso' : isBaja(r) ? 'Bajas' : 'Otros');
        const m = count(rs, k); const o = new Map(['Activos', 'En curso', 'Bajas', 'Otros'].map(l => [l, m.get(l) ?? 0] as const));
        const { parts, shares } = split(o);
        return { icon: 'M4 6h16M4 12h16M4 18h10', label: 'Contratos', value: this.f(rs.length), parts, shares, url: C };
      }
      case 'tarifas': {
        const porCliente = new Map<number, string>();
        for (const r of rs) if (!porCliente.has(r.IdCliente) || r.Tarifa) porCliente.set(r.IdCliente, r.Tarifa?.trim() || 'Sin tarifa');
        const { parts, shares } = split(count([...porCliente.values()], t => t), 3, 'Otras');
        return { icon: 'M8 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1', label: 'Clientes', value: this.f(porCliente.size), parts, shares, url: C };
      }
      case 'firma': {
        const env = rs.filter(r => r.EstadoFirma);
        const lab: Record<string, string> = { firmado: 'Firmados', pendiente: 'Pendientes', expirado: 'Caducados', cancelado: 'Cancelados' };
        const m = count(env, r => lab[r.EstadoFirma!] ?? 'Otros'); const o = new Map(['Firmados', 'Pendientes', 'Caducados', 'Cancelados'].map(l => [l, m.get(l) ?? 0] as const));
        const { parts, shares } = split(o);
        return { icon: 'M4 20h16M6 16l9.5-9.5a2.1 2.1 0 0 1 3 3L9 19H6z', label: 'Enviados a firma', value: this.f(env.length), parts, shares, url: C };
      }
      case 'colab': {
        const { parts, shares } = split(count(rs, r => r.NombreDelegacion?.trim() || 'Sin colaborador', kwhOf), 3, 'Resto');
        const t = rs.reduce((a, r) => a + kwhOf(r), 0);
        return { icon: 'M7 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6m10 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6M2 20v-1a5 5 0 0 1 10 0v1m0 0v-1a5 5 0 0 1 10 0v1', label: 'Consumo por colaborador', value: `${this.f(t / 1000)} MWh`, parts, shares, url: '/dashboard/resumen' };
      }
      case 'renov': {
        const now = Date.now();
        const k = (r: ContratoClienteRow) => { const t = r.ProximoVencimiento ? new Date(r.ProximoVencimiento).getTime() : NaN; if (isNaN(t) || t < now) return ''; const d = (t - now) / DAY; return d <= 30 ? 'En 30 días' : d <= 60 ? 'De 31 a 60 días' : d <= 90 ? 'De 61 a 90 días' : 'Más adelante'; };
        const m = count(rs.filter(r => k(r)), k); const o = new Map(['En 30 días', 'De 31 a 60 días', 'De 61 a 90 días', 'Más adelante'].map(l => [l, m.get(l) ?? 0] as const));
        const { parts, shares } = split(o, 0, '', true); const n = (m.get('En 30 días') ?? 0) + (m.get('De 31 a 60 días') ?? 0) + (m.get('De 61 a 90 días') ?? 0);
        return { icon: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4', label: 'Renuevan en 90 días', value: this.f(n), parts, shares, url: C };
      }
      default: {
        const c = this.consumo();
        const { parts, shares } = split(new Map([['Luz', c.luz], ['Gas', c.gas]]));
        return { icon: 'M13 3 5 13.5h6L10 21l8-10.5h-6z', label: 'Consumo anual', value: `${this.f(c.mwh)} MWh`, parts, shares, url: '/dashboard/resumen' };
      }
    }
  });

  readonly consumo = computed(() => {
    let luz = 0, gas = 0;
    for (const r of this.rows()) { if ((r.TipoEnergia ?? 'luz') === 'gas') gas += r.ConsumoTotal || 0; else luz += r.ConsumoTotal || 0; }
    const t = luz + gas;
    return { luz, gas, mwh: t / 1000, luzShare: t ? luz / t : 0, luzPct: t ? Math.round((luz / t) * 100) : 0 };
  });

  readonly clientes = computed(() => {
    const all = new Set<number>(), act = new Set<number>();
    for (const r of this.rows()) { all.add(r.IdCliente); if (est(r) === 'ACTIVO') act.add(r.IdCliente); }
    return { act: act.size, pct: all.size ? Math.round((act.size / all.size) * 100) : 0 };
  });

  readonly ultimo = computed(() => {
    const r = this.rows().filter(x => !isNaN(created(x))).sort((a, b) => created(b) - created(a))[0];
    if (!r) return null;
    const e = (r.EstadoResumen ?? '').toLowerCase().replace(/_/g, ' ');
    return {
      fecha: new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(created(r))),
      cliente: r.NombreComercialCliente || r.RazonSocialCliente || r.NombreCliente,
      cups: (r.CUPS?.[0] ?? '').slice(-4) || '—',
      estado: e ? e.charAt(0).toUpperCase() + e.slice(1) : '—',
      nif: r.NIF,
    };
  });

  readonly attn = computed(() => {
    const rs = this.rows(), now = Date.now();
    const C = '/dashboard/contratos/contratos';
    return [
      { i: 'firma', d: 'M4 6.5h16v11H4zM4 10h16', l: 'Firmas caducadas', n: rs.filter(r => r.EstadoFirma === 'expirado' || r.EstadoFirma === 'cancelado').length, url: C, qp: null },
      { i: 'pend', d: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l2.5 2', l: 'Pendientes de firma', n: rs.filter(r => r.EstadoFirma === 'pendiente').length, url: C, qp: { estado: 'para_firma' } },
      { i: 'tram', d: 'M6 20V4m0 1h11l-2.5 3.5L17 12H6', l: 'Para tramitar', n: rs.filter(r => est(r) === 'PARA_TRAMITAR').length, url: C, qp: { estado: 'para_tramitar' } },
      { i: 'inc', d: 'M12 4 2.8 19.5h18.4zM12 10v4M12 17h.01', l: 'Incidencias abiertas', n: this.stats.inc()?.length ?? 0, url: C, qp: { tramitacion: '1' } },
      { i: 'venc', d: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4', l: 'Próximas renovaciones', n: rs.filter(r => { const t = r.ProximoVencimiento ? new Date(r.ProximoVencimiento).getTime() : NaN; return t >= now && t <= now + 60 * DAY; }).length, url: C, qp: null },
    ];
  });
}
