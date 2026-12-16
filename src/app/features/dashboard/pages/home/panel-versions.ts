import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { PanelProComponent } from './panel-pro';
import { MesChartComponent } from './mes-chart';
import { TARIFA_TONOS, TarifaDonutComponent } from './tarifa-donut';
import { EvoChartComponent } from './evo-chart';
import { AdminChartComponent } from './admin-chart';
import { ContractService } from '../../../../core/services/contract.service';
import { TramitacionItem, TramitacionService } from '../../../../core/services/tramitacion.service';
import { CollaboratorScopeService } from '../../../../core/services/collaborator-scope.service';
import { ContratoClienteRow } from '../../../../core/models/contrato.model';

type Metric = 'cups' | 'kwh';
type Grupo = 'curso' | 'activo' | 'fin' | 'rech';

/** Estados de contrato en orden de avance, con su grupo y la clave del filtro de Contratos. */
const ESTADOS: { key: string; label: string; grupo: Grupo; qp?: string }[] = [
  { key: 'PREVIO', label: 'Previo', grupo: 'curso', qp: 'previo' },
  { key: 'PARA_ESTUDIO', label: 'En estudio', grupo: 'curso', qp: 'para_estudio' },
  { key: 'PARA_FIRMA', label: 'Para firma', grupo: 'curso', qp: 'para_firma' },
  { key: 'PARA_TRAMITAR', label: 'Para tramitar', grupo: 'curso', qp: 'para_tramitar' },
  { key: 'CONFIRMADO', label: 'Confirmado', grupo: 'curso', qp: 'confirmado' },
  { key: 'VALIDO', label: 'Válido', grupo: 'curso', qp: 'valido' },
  { key: 'ACTIVO', label: 'Activo', grupo: 'activo', qp: 'activo' },
  { key: 'FINALIZADO', label: 'Finalizado', grupo: 'fin', qp: 'finalizado' },
  { key: 'BAJA', label: 'Baja', grupo: 'fin', qp: 'baja' },
  { key: 'KO', label: 'KO', grupo: 'rech', qp: 'ko' },
  { key: 'DESESTIMADO', label: 'Desestimado', grupo: 'rech', qp: 'desestimado' },
  { key: 'ANULADO', label: 'Anulado', grupo: 'rech', qp: 'anulado' },
];
const GRUPOS: { key: Grupo; label: string; color: string; hint: string }[] = [
  { key: 'activo', label: 'Activos', color: '#8A8A8A', hint: 'Suministrando' },
  { key: 'curso', label: 'En curso', color: '#111111', hint: 'Del previo a la validación' },
  { key: 'fin', label: 'Bajas y finalizados', color: '#A3ADB9', hint: 'Ya no suministran' },
  { key: 'rech', label: 'Rechazados', color: '#3A3A3A', hint: 'KO, desestimados y anulados' },
];
const GCOLOR: Record<Grupo, string> = { activo: '#8A8A8A', curso: '#111111', fin: '#A3ADB9', rech: '#3A3A3A' };
const CURSO_SHADES = ['#B9D0F7', '#93B6F1', '#6C9BEA', '#4A83E4', '#111111', '#1F56B8'];
const nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

@Component({
  selector: 'app-panel-versions',
  standalone: true,
  imports: [AdminChartComponent, RouterLink, NgTemplateOutlet, PanelProComponent, EvoChartComponent, MesChartComponent, TarifaDonutComponent],
  templateUrl: './panel-versions.html',
  styleUrl: './panel-versions.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelVersionsComponent {
  readonly v = input.required<string>();
  /** Estilo visual de tarjetas y gráficas del Panel definitivo. */
  readonly s = input<string>('1');
  /** Disposición de las cuatro tarjetas de arriba. */
  readonly k = input<string>('1');
  /** Estilo de las líneas de la gráfica de evolución. */
  readonly l = input<string>('1');
  /** Tratamiento de números y ejes de la evolución. */
  readonly ax = input<string>('1');
  /** Versión de «Altas por mes». */
  readonly am = input<string>('1');
  /** Versión de «Cartera por tarifa». */
  readonly ct = input<string>('1');
  protected readonly Math = Math;
  private readonly contracts = inject(ContractService);
  private readonly tramitacion = inject(TramitacionService);
  private readonly scope = inject(CollaboratorScopeService);

  readonly contractsUrl = '/dashboard/contratos/contratos';
  readonly rows = signal<ContratoClienteRow[] | null>(null);
  readonly rowsErr = signal(false);
  readonly inc = signal<TramitacionItem[] | null>(null);
  readonly metric = signal<Metric>('cups');
  readonly loadedAt = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' }).format(new Date());

  constructor() {
    effect(() => {
      const target = this.scope.selected()?.id;
      untracked(() => this.load(target));
    });
  }

  load(target?: string): void {
    this.rows.set(null); this.rowsErr.set(false); this.inc.set(null);
    this.contracts.getContratos({ limit: 20000, orderBy: 'FechaCreacion', targetUserId: target }).subscribe({
      next: r => this.rows.set(r.data ?? []),
      error: () => this.rowsErr.set(true),
    });
    this.tramitacion.getIncidencias(undefined, target).subscribe({
      next: r => this.inc.set(r ?? []),
      error: () => this.inc.set([]),
    });
  }

  // ── Agregados ────────────────────────────────────────────────────────────
  private cupsOf(r: ContratoClienteRow): number { return r.CUPS?.length || 1; }
  private val(r: ContratoClienteRow, m: Metric): number { return m === 'cups' ? this.cupsOf(r) : (r.ConsumoTotal || 0); }

  readonly totals = computed(() => {
    const d = this.rows() ?? [];
    let cups = 0, kwh = 0, actCups = 0, actKwh = 0, cursoCups = 0, cursoKwh = 0, luz = 0, gas = 0, luzKwh = 0, gasKwh = 0;
    const g = (e: string) => ESTADOS.find(x => x.key === e)?.grupo;
    for (const r of d) {
      const c = this.cupsOf(r), k = r.ConsumoTotal || 0;
      cups += c; kwh += k;
      const gr = g((r.EstadoResumen ?? '').toUpperCase());
      if (gr === 'activo') { actCups += c; actKwh += k; }
      if (gr === 'curso') { cursoCups += c; cursoKwh += k; }
      if (r.TipoEnergia === 'gas') { gas += c; gasKwh += k; } else { luz += c; luzKwh += k; }
    }
    return { n: d.length, cups, kwh, actCups, actKwh, cursoCups, cursoKwh, luz, gas, luzKwh, gasKwh };
  });

  private estadosFor(m: Metric) {
    const d = this.rows() ?? [];
    const acc = new Map<string, { n: number; cups: number; kwh: number }>();
    for (const r of d) {
      const k = (r.EstadoResumen ?? '').toUpperCase();
      const a = acc.get(k) ?? { n: 0, cups: 0, kwh: 0 };
      a.n++; a.cups += this.cupsOf(r); a.kwh += r.ConsumoTotal || 0; acc.set(k, a);
    }
    const tot = Math.max(1, m === 'cups' ? this.totals().cups : this.totals().kwh);
    let shade = 0;
    const list = ESTADOS.map(e => {
      const a = acc.get(e.key) ?? { n: 0, cups: 0, kwh: 0 };
      const value = m === 'cups' ? a.cups : a.kwh;
      const color = e.grupo === 'curso' ? CURSO_SHADES[shade++ % CURSO_SHADES.length] : GCOLOR[e.grupo];
      return { ...e, ...a, value, pct: (value / tot) * 100, color };
    });
    const max = Math.max(1, ...list.map(x => x.value));
    return list.map(x => ({ ...x, w: x.value ? Math.max(2, (x.value / max) * 100) : 0 }));
  }
  readonly estados = computed(() => this.estadosFor('cups'));
  readonly estadosK = computed(() => this.estadosFor('kwh'));

  readonly grupos = computed(() => {
    const es = this.estados();
    const totCups = Math.max(1, this.totals().cups), totKwh = Math.max(1, this.totals().kwh);
    return GRUPOS.map(g => {
      const xs = es.filter(e => e.grupo === g.key);
      const cups = xs.reduce((a, x) => a + x.cups, 0), kwh = xs.reduce((a, x) => a + x.kwh, 0), n = xs.reduce((a, x) => a + x.n, 0);
      return { ...g, n, cups, kwh, pctCups: (cups / totCups) * 100, pctKwh: (kwh / totKwh) * 100 };
    });
  });

  /** Donut (conic-gradient) de los grupos, por CUPS o por consumo. */
  donut(m: Metric): string {
    let acc = 0;
    const stops = this.grupos().map(g => { const p = m === 'cups' ? g.pctCups : g.pctKwh; const s = `${g.color} ${acc}% ${acc + p}%`; acc += p; return s; });
    return `conic-gradient(${stops.join(', ')})`;
  }

  protected readonly tonos = TARIFA_TONOS;
  readonly tarifas = computed(() => {
    const d = this.rows() ?? [];
    const acc = new Map<string, { cups: number; kwh: number }>();
    for (const r of d) {
      const t = r.Tarifa ? (r.Tarifa.toUpperCase().startsWith('R') ? 'Gas (RL)' : r.Tarifa.replace('VE', '')) : 'Sin tarifa';
      const a = acc.get(t) ?? { cups: 0, kwh: 0 };
      a.cups += this.cupsOf(r); a.kwh += r.ConsumoTotal || 0; acc.set(t, a);
    }
    const totC = Math.max(1, this.totals().cups), totK = Math.max(1, this.totals().kwh);
    const m = this.metric();
    let list = [...acc.entries()].map(([k, a]) => ({ k, ...a, pc: (a.cups / totC) * 100, pk: (a.kwh / totK) * 100 }));
    list.sort((a, b) => (m === 'cups' ? b.cups - a.cups : b.kwh - a.kwh));
    if (list.length > 6) {
      const rest = list.slice(5);
      list = [...list.slice(0, 5), { k: 'Otras', cups: rest.reduce((a, x) => a + x.cups, 0), kwh: rest.reduce((a, x) => a + x.kwh, 0), pc: rest.reduce((a, x) => a + x.pc, 0), pk: rest.reduce((a, x) => a + x.pk, 0) }];
    }
    const max = Math.max(1, ...list.map(x => (m === 'cups' ? x.cups : x.kwh)));
    return list.map(x => ({ ...x, value: m === 'cups' ? x.cups : x.kwh, w: Math.max(2, ((m === 'cups' ? x.cups : x.kwh) / max) * 100) }));
  });

  /** Altas de los últimos 12 meses (fecha de creación), con CUPS y consumo. */
  readonly meses = computed(() => {
    const d = this.rows() ?? [];
    const now = new Date();
    const months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 11 + i, 1));
    const key = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
    const acc = new Map(months.map(m => [key(m), { cups: 0, kwh: 0, act: 0, bajas: 0, curso: 0, otro: 0 }]));
    const grp = (e: string) => ESTADOS.find(x => x.key === e)?.grupo;
    const hoy = key(now) + '-' + String(now.getDate()).padStart(2, '0');
    for (const r of d) {
      const a = acc.get((r.FechaCreacion ?? '').slice(0, 7));
      if (!a) continue;
      a.cups += this.cupsOf(r); a.kwh += r.ConsumoTotal || 0;
      const gr = grp((r.EstadoResumen ?? '').toUpperCase());
      if (gr === 'activo') a.act += this.cupsOf(r); else if (gr === 'curso') a.curso += this.cupsOf(r); else a.otro += this.cupsOf(r);
    }
    // Bajas: contratos de baja o finalizados, en el mes en que terminó el suministro.
    for (const r of d) {
      const e = (r.EstadoResumen ?? '').toUpperCase();
      const f = (r.FechaFin ?? '').slice(0, 10);
      if ((e !== 'BAJA' && e !== 'FINALIZADO') || !f || f > hoy) continue;
      const b = acc.get(f.slice(0, 7)); if (b) b.bajas += this.cupsOf(r);
    }
    const mf = new Intl.DateTimeFormat('es-ES', { month: 'short' });
    const m = this.metric();
    const list = months.map(x => ({ key: key(x), label: mf.format(x).replace('.', ''), year: x.getFullYear(), ...acc.get(key(x))! }));
    const max = Math.max(1, ...list.map(x => (m === 'cups' ? x.cups : x.kwh)));
    const maxC = Math.max(1, ...list.map(x => x.cups)), maxK = Math.max(1, ...list.map(x => x.kwh));
    return list.map(x => ({ ...x, value: m === 'cups' ? x.cups : x.kwh, h: ((m === 'cups' ? x.cups : x.kwh) / max) * 100, hc: (x.cups / maxC) * 100, hk: (x.kwh / maxK) * 100, pa: (x.act / maxC) * 100, pac: ((x.act + x.curso) / maxC) * 100 }));
  });
  /** Altas de los últimos 30 días, día a día. */
  readonly dias = computed(() => {
    const d = this.rows() ?? [];
    const now = new Date();
    const days = Array.from({ length: 30 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29 + i));
    const key = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const acc = new Map(days.map(x => [key(x), { cups: 0, kwh: 0 }]));
    for (const r of d) { const a = acc.get((r.FechaCreacion ?? '').slice(0, 10)); if (a) { a.cups += this.cupsOf(r); a.kwh += r.ConsumoTotal || 0; } }
    const mf = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
    return days.map(x => ({ key: key(x), label: mf.format(x).replace('.', ''), year: x.getFullYear(), ...acc.get(key(x))! }));
  });
  readonly g3 = input<string>('1');
  /** Cabecera del panel: 1 actual, 2 sin cabecera, 3 migas, 4 saludo, 5 tira con cifras. */
  readonly hd = input<string>('1');
  /** Panel completo: 0 actual, 1 mosaico, 2 informe, 3 mesa de trabajo. */
  readonly full = input<string>('0');
  readonly gcol: Record<string, string> = { activo: '#0872AD', curso: '#111111', fin: '#B5B5B5', rech: '#6B6B6B' };
  readonly cadRows = computed(() => this.atencion().firmaCad.slice(0, 6).map(r => ({ t: r.NombreCliente || 'Cliente', cups: r.CUPS?.[0] ?? '', tar: r.Tarifa ?? '', del: r.NombreDelegacion ?? '', kwh: r.ConsumoTotal || 0 })));
  readonly diasMax = computed(() => Math.max(1, ...this.dias().map(d => d.cups)));
  readonly mesMax = computed(() => Math.max(1, ...this.meses().map(m => Math.max(m.cups, m.bajas))));
  readonly kanban = computed(() => GRUPOS.map(g => { const es = this.estados().filter(e => e.grupo === g.key); return { ...g, color: this.gcol[g.key], es, cups: es.reduce((a, e) => a + e.cups, 0), n: es.reduce((a, e) => a + e.n, 0) }; }));
  readonly hoyLargo = (() => { const s = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()); return s.charAt(0).toUpperCase() + s.slice(1); })();
  readonly saludo = (() => { const h = new Date().getHours(); return h < 14 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches'; })();

  // ══════ Panel estilo admin ══════
  readonly admTar = signal<'cups' | 'kwh'>('cups');
  readonly admTab = signal<'cad' | 'firmar' | 'inc'>('cad');
  readonly admPage = signal(0);
  readonly admSel = signal<ReadonlySet<number>>(new Set());
  readonly hoyTxt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' }).format(new Date());
  /** Últimos 60 días día a día: los 30 últimos son el periodo actual y los 30 de antes el anterior. */
  readonly adm = computed(() => {
    const d = this.rows() ?? [];
    const now = new Date();
    const days = Array.from({ length: 60 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 59 + i));
    const key = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const acc = new Map(days.map(x => [key(x), { c: 0, k: 0 }]));
    const y = now.getFullYear();
    const mc = Array(12).fill(0), mp = Array(12).fill(0), mk = Array(12).fill(0), mkp = Array(12).fill(0);
    for (const r of d) {
      const f = r.FechaCreacion ?? '';
      const a = acc.get(f.slice(0, 10)); if (a) { a.c += this.cupsOf(r); a.k += r.ConsumoTotal || 0; }
      const fy = +f.slice(0, 4), fm = +f.slice(5, 7) - 1;
      if (fy === y) { mc[fm] += this.cupsOf(r); mk[fm] += (r.ConsumoTotal || 0) / 1000; }
      else if (fy === y - 1) { mp[fm] += this.cupsOf(r); mkp[fm] += (r.ConsumoTotal || 0) / 1000; }
    }
    const vals = days.map(x => acc.get(key(x))!);
    const df = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
    const cur = vals.slice(30), prev = vals.slice(0, 30);
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    const curC = cur.map(v => v.c), prevC = prev.map(v => v.c), curK = cur.map(v => v.k / 1000), prevK = prev.map(v => v.k / 1000);
    const ch = (a: number, b: number) => (b ? ((a - b) / b) * 100 : null);
    const sC = sum(curC), pC = sum(prevC), sK = sum(curK), pK = sum(prevK);
    const avg = sC ? (sK * 1000) / sC : 0, avgP = pC ? (pK * 1000) / pC : 0;
    const rango = (xs: Date[]) => `${df.format(xs[0]).replace('.', '')} – ${df.format(xs[xs.length - 1]).replace('.', '')}`;
    const mf = new Intl.DateTimeFormat('es-ES', { month: 'short' });
    return {
      labels: days.slice(30).map(x => df.format(x).replace('.', '')),
      curC, prevC, curK, prevK,
      sC, pC, sK, pK, avg, avgP,
      dC: ch(sC, pC), dK: ch(sK, pK), dA: ch(avg, avgP),
      rCur: rango(days.slice(30)), rPrev: rango(days.slice(0, 30)),
      meses: Array.from({ length: 12 }, (_, i) => mf.format(new Date(y, i, 1)).replace('.', '')),
      mc, mp, mk, mkp, y, sMC: sum(mc), sMK: sum(mk), sMP: sum(mp.slice(0, now.getMonth() + 1)),
    };
  });
  /** Línea pequeña (sparkline) para una serie, en un lienzo de 100×32. */
  spark(xs: number[]): string {
    const max = Math.max(1, ...xs), n = Math.max(1, xs.length - 1);
    return xs.map((v, i) => `${i ? 'L' : 'M'} ${((i / n) * 100).toFixed(2)} ${(30 - (v / max) * 28).toFixed(2)}`).join(' ');
  }
  pctTxt(n: number | null): string { return n == null ? '—' : `${nf1.format(Math.abs(n))} %`; }
  readonly admTarList = computed(() => {
    const m = this.admTar();
    const list = [...this.tarifas()].sort((a, b) => (m === 'cups' ? b.cups - a.cups : b.kwh - a.kwh));
    const max = Math.max(1, ...list.map(x => (m === 'cups' ? x.cups : x.kwh)));
    return list.map(x => ({ k: x.k, v: m === 'cups' ? this.fmt(x.cups) : this.mwh(x.kwh), p: m === 'cups' ? x.pc : x.pk, w: ((m === 'cups' ? x.cups : x.kwh) / max) * 100 }));
  });
  /** Filas de la tabla según la pestaña. */
  readonly admRows = computed(() => {
    const d = this.rows() ?? [];
    const t = this.admTab();
    if (t === 'inc') return (this.inc() ?? []).map(i => ({ cli: i.clienteNombre || 'Contrato', sub: i.registro?.motivo || i.estadoContrato || 'Incidencia en la tramitación', cups: i.cups || '—', tarifa: '—', kwh: 0, col: '—', fecha: i.registro?.desde ?? i.fechaEstado ?? '', estado: (!i.registro || i.registro.resultado == null) ? 'Le toca a usted' : 'En revisión', tono: (!i.registro || i.registro.resultado == null) ? 'warn' : 'info', q: { tramitacion: 1 } as Record<string, unknown> }));
    const xs = t === 'cad'
      ? d.filter(r => r.EstadoFirma === 'expirado' || r.EstadoFirma === 'cancelado')
      : d.filter(r => r.EstadoFirma === 'pendiente' || ((r.EstadoResumen ?? '').toUpperCase() === 'PARA_FIRMA' && !r.EstadoFirma));
    return xs.map(r => ({ cli: r.NombreComercialCliente || r.NombreCliente || 'Cliente', sub: r.NIF || '', cups: r.CUPS?.[0] ?? '—', tarifa: r.Tarifa || '—', kwh: r.ConsumoTotal || 0, col: r.NombreDelegacion || '—', fecha: r.FechaCreacion ?? '',
      estado: t === 'cad' ? (r.EstadoFirma === 'cancelado' ? 'Firma cancelada' : 'Firma caducada') : (r.EstadoFirma === 'pendiente' ? 'Esperando firma' : 'Sin enviar'),
      tono: t === 'cad' ? 'bad' : (r.EstadoFirma === 'pendiente' ? 'info' : 'warn'), q: { q: r.NIF } as Record<string, unknown> }));
  });
  readonly admPageRows = computed(() => this.admRows().slice(this.admPage() * 8, this.admPage() * 8 + 8));
  setAdmTab(t: 'cad' | 'firmar' | 'inc'): void { this.admTab.set(t); this.admPage.set(0); this.admSel.set(new Set()); }
  toggleSel(i: number): void { const s = new Set(this.admSel()); if (s.has(i)) s.delete(i); else s.add(i); this.admSel.set(s); }
  toggleAll(): void { const n = this.admPageRows().length; this.admSel.set(this.admSel().size === n ? new Set() : new Set(Array.from({ length: n }, (_, i) => i))); }

  readonly mesesLine = computed(() => {
    const ms = this.meses();
    const pts = (f: (x: (typeof ms)[number]) => number) => ms.map((x, i) => `${(i / (ms.length - 1)) * 100},${95 - f(x) * 0.9}`).join(' ');
    return { c: pts(x => x.hc), k: pts(x => x.hk) };
  });

  readonly delegaciones = computed(() => {
    const d = this.rows() ?? [];
    const acc = new Map<string, { cups: number; kwh: number; act: number; curso: number; fin: number }>();
    const g = (e: string) => ESTADOS.find(x => x.key === e)?.grupo;
    for (const r of d) {
      const k = r.NombreDelegacion || 'Sin colaborador';
      const a = acc.get(k) ?? { cups: 0, kwh: 0, act: 0, curso: 0, fin: 0 };
      const c = this.cupsOf(r); const gr = g((r.EstadoResumen ?? '').toUpperCase());
      a.cups += c; a.kwh += r.ConsumoTotal || 0;
      if (gr === 'activo') a.act += c; else if (gr === 'curso') a.curso += c; else if (gr === 'fin') a.fin += c;
      acc.set(k, a);
    }
    const m = this.metric();
    const list = [...acc.entries()].map(([k, a]) => ({ k, ...a })).sort((a, b) => (m === 'cups' ? b.cups - a.cups : b.kwh - a.kwh)).slice(0, 8);
    const max = Math.max(1, ...list.map(x => (m === 'cups' ? x.cups : x.kwh)));
    return list.map(x => ({ ...x, w: ((m === 'cups' ? x.cups : x.kwh) / max) * 100, ret: x.act + x.fin ? Math.round((x.act / (x.act + x.fin)) * 100) : null }));
  });

  /** Matriz estado (grupo) × tarifa, con intensidad para el mapa de calor. */
  readonly matriz = computed(() => {
    const d = this.rows() ?? [];
    const tk = (r: ContratoClienteRow) => r.Tarifa ? (r.Tarifa.toUpperCase().startsWith('R') ? 'Gas (RL)' : r.Tarifa.replace('VE', '')) : 'Sin tarifa';
    const cols = this.tarifas().map(t => t.k).filter(k => k !== 'Otras');
    const g = (e: string) => ESTADOS.find(x => x.key === e)?.grupo;
    const cell = new Map<string, number>(); const kcell = new Map<string, number>();
    for (const r of d) {
      const gr = g((r.EstadoResumen ?? '').toUpperCase()); if (!gr) continue;
      const c = cols.includes(tk(r)) ? tk(r) : 'Otras';
      const k = gr + '|' + c; cell.set(k, (cell.get(k) ?? 0) + this.cupsOf(r)); kcell.set(k, (kcell.get(k) ?? 0) + (r.ConsumoTotal || 0));
    }
    const all = [...cols, 'Otras'];
    const max = Math.max(1, ...cell.values());
    return { cols: all, rows: GRUPOS.map(gp => ({ ...gp, cells: all.map(c => { const v = cell.get(gp.key + '|' + c) ?? 0; return { v, k: kcell.get(gp.key + '|' + c) ?? 0, a: v ? 0.12 + 0.88 * Math.sqrt(v / max) : 0 }; }), tot: all.reduce((a, c) => a + (cell.get(gp.key + '|' + c) ?? 0), 0), totK: all.reduce((a, c) => a + (kcell.get(gp.key + '|' + c) ?? 0), 0) })) };
  });

  // ── Gráficos visuales (versiones 8–10) ──────────────────────────────────
  /** Anillos SVG por grupo: dasharray sobre la circunferencia de cada radio. */
  ring(r: number, m: Metric) {
    const C = 2 * Math.PI * r; let off = 0;
    return this.grupos().map(g => {
      const p = (m === 'cups' ? g.pctCups : g.pctKwh) / 100;
      const seg = { color: g.color, dash: `${Math.max(0, p * C - 3)} ${C}`, off: -off * C };
      off += p; return seg;
    });
  }
  /** Áreas suaves (0–100) de altas por mes para CUPS y consumo. */
  readonly areas = computed(() => {
    const ms = this.meses();
    const n = ms.length - 1;
    const path = (vals: number[]) => {
      const pts = vals.map((v, i) => [(i / n) * 100, 96 - v * 0.86]);
      let d = `M ${pts[0][0]} ${pts[0][1]}`;
      for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; const cx = (x0 + x1) / 2; d += ` C ${cx} ${y0}, ${cx} ${y1}, ${x1} ${y1}`; }
      return { line: d, area: d + ` L 100 100 L 0 100 Z` };
    };
    return { c: path(ms.map(x => x.hc)), k: path(ms.map(x => x.hk)) };
  });
  /** Gofre de 100 casillas por grupo (resto mayor), para CUPS o consumo. */
  waffle(m: Metric): string[] {
    const gs = this.grupos().map(g => ({ c: g.color, p: m === 'cups' ? g.pctCups : g.pctKwh }));
    const base = gs.map(g => Math.floor(g.p));
    let left = 100 - base.reduce((a, b) => a + b, 0);
    gs.map((g, i) => ({ i, r: g.p - Math.floor(g.p) })).sort((a, b) => b.r - a.r).forEach(x => { if (left > 0) { base[x.i]++; left--; } });
    return gs.flatMap((g, i) => Array(base[i]).fill(g.c));
  }
  /** Mapa de rectángulos de tarifas: área = consumo, con sus CUPS dentro. */
  readonly treemap = computed(() => {
    const items = this.tarifas().map(t => ({ k: t.k, w: t.kwh, cups: t.cups, kwh: t.kwh, pk: t.pk })).filter(t => t.w > 0).sort((a, b) => b.w - a.w);
    const out: { k: string; cups: number; kwh: number; pk: number; x: number; y: number; w: number; h: number }[] = [];
    const split = (xs: typeof items, x: number, y: number, w: number, h: number) => {
      if (!xs.length) return;
      if (xs.length === 1) { out.push({ ...xs[0], x, y, w, h }); return; }
      const tot = xs.reduce((a, b) => a + b.w, 0);
      let acc = 0, i = 0;
      while (i < xs.length - 1 && acc + xs[i].w <= tot / 2) acc += xs[i++].w;
      if (i === 0) { acc = xs[0].w; i = 1; }
      const f = acc / tot;
      if (w >= h) { split(xs.slice(0, i), x, y, w * f, h); split(xs.slice(i), x + w * f, y, w * (1 - f), h); }
      else { split(xs.slice(0, i), x, y, w, h * f); split(xs.slice(i), x, y + h * f, w, h * (1 - f)); }
    };
    split(items, 0, 0, 100, 100);
    const pal = ['#111111', '#4A83E4', '#8A8A8A', '#6C9BEA', '#E8A317', '#A3ADB9'];
    return out.map((r, i) => ({ ...r, color: pal[i % pal.length] }));
  });
  /** Arco de medio círculo (0–100 %). */
  gauge(p: number): string { const a = Math.PI * (1 - Math.min(100, Math.max(0, p)) / 100); return `M 10 60 A 50 50 0 0 1 ${60 + 50 * Math.cos(a)} ${60 - 50 * Math.sin(a)}`; }
  readonly firmasOk = computed(() => {
    const d = this.rows() ?? [];
    const firmado = d.filter(r => r.EstadoFirma === 'firmado').length;
    const enviadas = d.filter(r => r.EstadoFirma).length;
    return enviadas ? (firmado / enviadas) * 100 : 0;
  });

  /** Altas de los últimos 30 días frente a los 30 anteriores. */
  readonly vent = computed(() => {
    const now = Date.now(); let aC = 0, aK = 0, bC = 0, bK = 0;
    for (const r of this.rows() ?? []) {
      const t = r.FechaCreacion ? Date.parse(r.FechaCreacion) : NaN; if (Number.isNaN(t)) continue;
      const d = (now - t) / 86_400_000;
      if (d >= 0 && d < 30) { aC += this.cupsOf(r); aK += r.ConsumoTotal || 0; } else if (d >= 30 && d < 60) { bC += this.cupsOf(r); bK += r.ConsumoTotal || 0; }
    }
    const ch = (x: number, y: number) => (y ? ((x - y) / y) * 100 : null);
    const avgA = aC ? aK / aC : 0, avgB = bC ? bK / bC : 0;
    return { aC, aK, avgA, dC: ch(aC, bC), dK: ch(aK, bK), dA: ch(avgA, avgB) };
  });
  dpct(n: number | null): string { return n == null ? '—' : `${n > 0 ? '↑' : n < 0 ? '↓' : ''} ${nf1.format(Math.abs(n))} %`; }

  // ── Lo que pide atención ────────────────────────────────────────────────
  readonly atencion = computed(() => {
    const d = this.rows() ?? [];
    const firmaPend = d.filter(r => r.EstadoFirma === 'pendiente');
    const firmaCad = d.filter(r => r.EstadoFirma === 'expirado' || r.EstadoFirma === 'cancelado');
    const sinEnviar = d.filter(r => (r.EstadoResumen ?? '').toUpperCase() === 'PARA_FIRMA' && !r.EstadoFirma);
    const tramitar = d.filter(r => (r.EstadoResumen ?? '').toUpperCase() === 'PARA_TRAMITAR');
    const inc = this.inc() ?? [];
    const suyas = inc.filter(i => !i.registro || i.registro.resultado == null);
    return {
      inc, suyas: suyas.length, revision: inc.length - suyas.length,
      firmaPend: firmaPend.length, firmaCad, sinEnviar: sinEnviar.length, tramitar: tramitar.length,
      kwhFirma: firmaPend.reduce((a, r) => a + (r.ConsumoTotal || 0), 0) + sinEnviar.reduce((a, r) => a + (r.ConsumoTotal || 0), 0),
      total: inc.length + firmaCad.length,
    };
  });
  readonly incList = computed(() => (this.inc() ?? []).slice(0, 6).map(i => {
    const suya = !i.registro || i.registro.resultado == null;
    return {
      t: i.clienteNombre || i.cups || 'Contrato', cups: i.cups,
      m: i.registro?.motivo || i.registro?.documentacionNecesaria || i.informacionComplementaria || i.estadoContrato || 'Incidencia en la tramitación',
      suya, when: this.ago(i.registro?.desde ?? i.fechaEstado),
    };
  }));

  readonly embudo = computed(() => {
    const es = this.estados().filter(e => e.grupo === 'curso' || e.grupo === 'activo');
    const max = Math.max(1, ...es.map(e => e.value));
    return es.map(e => ({ ...e, w: e.value ? Math.max(3, (e.value / max) * 100) : 0 }));
  });

  // ── Formato ─────────────────────────────────────────────────────────────
  nf1(n: number): string { return nf1.format(n); }
  fmt(n: number | null | undefined): string { return n == null ? '—' : nf.format(Math.round(n)); }
  mwh(kwh: number | null | undefined): string {
    if (kwh == null) return '—';
    const m = kwh / 1000;
    return m >= 10000 ? `${nf1.format(m / 1000)} GWh` : `${nf.format(Math.round(m))} MWh`;
  }
  /** Consumo corto para etiquetas estrechas: siempre en GWh con un decimal. */
  gwh(kwh: number): string { return `${nf1.format(kwh / 1e6)} GWh`; }
  pct(n: number): string { return n > 0 && n < 1 ? '<1 %' : `${Math.round(n)} %`; }
  mv(cups: number, kwh: number): string { return this.metric() === 'cups' ? this.fmt(cups) : this.mwh(kwh); }
  mvv(v: number): string { return this.metric() === 'cups' ? this.fmt(v) : this.mwh(v); }
  unit(): string { return this.metric() === 'cups' ? 'CUPS' : 'consumo anual'; }
  private ago(iso: string | null | undefined): string {
    if (!iso) return '';
    const t = Date.parse(iso); if (!t) return '';
    const d = Math.floor((Date.now() - t) / 86400000);
    return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : d < 30 ? `hace ${d} días` : d < 365 ? `hace ${Math.floor(d / 30)} meses` : `hace ${Math.floor(d / 365)} años`;
  }
}
