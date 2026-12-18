import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DashStatsService } from '../../../../core/services/dash-stats.service';
import { ContratoClienteRow } from '../../../../core/models/contrato.model';
import { NcAreaComponent, NcBarsComponent, NcGaugeComponent } from './noche-charts';

const DAY = 86400000;
const CURSO = new Set(['PREVIO', 'PARA_ESTUDIO', 'PARA_FIRMA', 'PARA_TRAMITAR', 'CONFIRMADO', 'VALIDO']);
const est = (r: ContratoClienteRow) => (r.EstadoResumen ?? '').toUpperCase();
const cupsOf = (r: ContratoClienteRow) => r.CUPS?.length || 1;
const created = (r: ContratoClienteRow) => (r.FechaCreacion ? new Date(r.FechaCreacion).getTime() : NaN);
const nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
const nf1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : a ? 100 : 0);
const isBaja = (r: ContratoClienteRow) => est(r).includes('BAJA');
/** Fecha de la baja: fin del contrato o, si no la tiene, su último movimiento. */
const bajaAt = (r: ContratoClienteRow) => { const v = r.FechaFin ?? r.UltimoMovimiento; return v ? new Date(v).getTime() : NaN; };
const kwhOf = (r: ContratoClienteRow) => r.ConsumoTotal || 0;
type GrafId = 'consumo' | 'mwh' | 'energia' | 'neto' | 'cups';
const GRAF_KEY = 'apolo-panel-grafica';
const GRAFS: { id: GrafId; l: string }[] = [
  { id: 'consumo', l: 'Altas y bajas' }, { id: 'mwh', l: 'Cartera en MWh' }, { id: 'energia', l: 'Luz y gas' },
  { id: 'neto', l: 'Crecimiento neto' }, { id: 'cups', l: 'CUPS' },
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
        <!-- Medidor -->
        <section class="np-cell np-gauge">
          <app-nc-gauge [value]="consumo().luzShare" [size]="230">
            <div class="np-gauge__c">
              <span class="np-gauge__ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/></svg></span>
              <p class="np-sub">Consumo anual</p>
              <p class="np-gauge__v">{{ f(consumo().mwh) }} MWh</p>
            </div>
          </app-nc-gauge>
          <ul class="np-legend np-legend--c"><li><i class="is-on"></i><u>Luz {{ consumo().luzPct }} %</u></li><li><i></i><u>Gas {{ 100 - consumo().luzPct }} %</u></li></ul>
          <a class="np-btn" routerLink="/dashboard/resumen">Ver detalle<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg></a>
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

  /** CUPS acumulados al cierre de cada día del periodo. */
  readonly cartera = computed(() => {
    const rs = this.rows(), { dates } = this.serie();
    const times = rs.map(r => [created(r), cupsOf(r)] as const).filter(([t]) => !isNaN(t)).sort((a, b) => a[0] - b[0]);
    const total = rs.reduce((a, r) => a + cupsOf(r), 0), sinFecha = total - times.reduce((a, [, n]) => a + n, 0);
    let i = 0, acc = sinFecha;
    const series = dates.map(d => { const end = d.getTime() + DAY; while (i < times.length && times[i][0] < end) acc += times[i++][1]; return acc; });
    const start = series[0] ?? 0;
    return { total, series, d: pct(series[series.length - 1] ?? 0, start) };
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
  /** Cartera neta en kWh al cierre de cada día: consumo de lo dado de alta menos lo dado de baja. */
  private netKwh(rs: ContratoClienteRow[]): number[] {
    const sinFecha = rs.filter(r => isNaN(created(r)) && !isBaja(r)).reduce((a, r) => a + kwhOf(r), 0);
    const ev = [...rs.map(r => [created(r), kwhOf(r)] as const), ...rs.filter(isBaja).map(r => [bajaAt(r), -kwhOf(r)] as const)];
    return this.acc(ev, sinFecha);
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
      case 'mwh': {
        const v1 = mwh(this.netKwh(rs));
        return { ...base, v1, n1: 'Cartera', big: `${this.f(last(v1))} MWh`, sub: 'Consumo anual de la cartera, sin las bajas', d: pct(last(v1), v1[0] ?? 0), vs: enP };
      }
      case 'energia': {
        const gas = (r: ContratoClienteRow) => (r.TipoEnergia ?? 'luz') === 'gas';
        const v1 = mwh(this.netKwh(rs.filter(r => !gas(r)))), v2 = mwh(this.netKwh(rs.filter(gas)));
        const t = last(v1) + last(v2), t0 = (v1[0] ?? 0) + (v2[0] ?? 0);
        return { ...base, v1, n1: 'Luz', v2, n2: 'Gas', big: `${this.f(t)} MWh`, sub: `Cartera por energía: ${this.f(last(v1))} MWh de luz y ${this.f(last(v2))} MWh de gas`, d: pct(t, t0), vs: enP };
      }
      case 'neto': {
        const v1 = this.accIn(rs.map(r => [created(r), 1] as const));
        const v2 = this.accIn(rs.filter(isBaja).map(r => [bajaAt(r), 1] as const));
        const net = last(v1) - last(v2), prevNet = rs.filter(r => inWin(created(r), prevFrom, from)).length - bajasR(prevFrom, from).length;
        return { ...base, unit: '', v1, n1: 'Altas', v2, n2: 'Bajas', k2: 'down' as const, big: `${net >= 0 ? '+' : ''}${this.f(net)}`, sub: `Contratos netos: ${this.f(last(v1))} altas y ${this.f(last(v2))} bajas`, d: pct(net, prevNet), vs: vsP };
      }
      default: {
        const c = this.cartera();
        return { ...base, unit: '', v1: c.series, n1: 'CUPS', big: this.f(c.total), sub: 'CUPS en cartera', d: c.d, vs: enP };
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

  readonly consumo = computed(() => {
    let luz = 0, gas = 0;
    for (const r of this.rows()) { if ((r.TipoEnergia ?? 'luz') === 'gas') gas += r.ConsumoTotal || 0; else luz += r.ConsumoTotal || 0; }
    const t = luz + gas;
    return { mwh: t / 1000, luzShare: t ? luz / t : 0, luzPct: t ? Math.round((luz / t) * 100) : 0 };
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
      { i: 'venc', d: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4', l: 'Vencen en 60 días', n: rs.filter(r => { const t = r.ProximoVencimiento ? new Date(r.ProximoVencimiento).getTime() : NaN; return t >= now && t <= now + 60 * DAY; }).length, url: C, qp: null },
    ];
  });
}
