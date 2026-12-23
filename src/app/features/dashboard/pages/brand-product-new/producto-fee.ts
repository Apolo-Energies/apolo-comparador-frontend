import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { ProviderService } from '../../../../core/services/provider.service';
import { Tariff } from '../../../../core/models/provider.model';
import { calcularPotencia, calcularPrecios } from '../../../../core/services/calculator-tariff.helpers';
import { PeriodNumber } from '../../../../shared/constants/period';
import { PreciosMbStore } from '../../../../core/pricing/precios-mb.store';
import { COEF_POT, MAX_FEE_E, MAX_FEE_P, Tarifa, eur, nf } from '../../../../core/pricing/precios-mb';

const PS: PeriodNumber[] = [1, 2, 3, 4, 5, 6] as PeriodNumber[];
/** Cliente tipo por defecto de cada tarifa y reparto del consumo por periodo (%). */
const DEF: Record<string, { mwh: number; kw: number; reparto: number[] }> = {
  '3.0TD': { mwh: 60, kw: 25, reparto: [15, 20, 15, 15, 10, 25] },
  '6.1TD': { mwh: 400, kw: 150, reparto: [15, 20, 15, 15, 10, 25] },
};

/**
 * Crear producto 3.0TD / 6.1TD (21-12-2026, Javi): como el comparador, la marca elige un
 * producto de Apolo (su precio es la base) y le suma su fee de energía (€/MWh) y de potencia
 * (€/kW·año), global o por periodo, con los mismos límites y la misma fórmula de comisión
 * (calcularPrecios/calcularPotencia y calculateComision del comparador). Productos y precios
 * base salen de /provider/tariffs (base de datos local).
 */
@Component({
  selector: 'app-producto-fee',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './producto-fee.html',
})
export class ProductoFeeComponent {
  readonly tarifa = input.required<Tarifa>();
  readonly marca = input.required<string>();
  readonly nombre = input('');

  private readonly provider = inject(ProviderService);
  private readonly store = inject(PreciosMbStore);
  private readonly router = inject(Router);
  readonly nf = nf; readonly eur = eur; readonly PS = PS; readonly MAX_E = MAX_FEE_E; readonly MAX_P = MAX_FEE_P;

  readonly tariffs = signal<Tariff[] | null>(null);
  readonly error = signal(false);
  readonly producto = signal('');
  readonly omie = signal(70);
  readonly modo = signal<'global' | 'periodos'>('global');
  readonly feeE = signal(10);
  readonly feeP = signal(2);
  readonly feeEp = signal<number[]>([10, 10, 10, 10, 10, 10]);
  readonly feePp = signal<number[]>([2, 2, 2, 2, 2, 2]);
  readonly mwh = signal(60);
  readonly kw = signal(25);
  readonly ncli = signal(20);
  readonly reparto = signal<number[]>([15, 20, 15, 15, 10, 25]);

  /** Escalas para las barras (precio al cliente más alto de cada bloque). */
  readonly maxE = computed(() => Math.max(1e-9, ...this.filas().map(f => f.eOferta)));
  readonly maxP = computed(() => Math.max(1e-9, ...this.filas().map(f => f.pOferta)));
  pct(v: number, max: number): number { return Math.max(0, (v / max) * 100); }

  constructor() {
    this.provider.getByUser().subscribe({
      next: p => { this.tariffs.set(p?.tariffs ?? []); const o = p?.priceMedioOmie?.avgEurMwh; if (o) this.omie.set(Math.round(o * 100) / 100); },
      error: () => { this.tariffs.set([]); this.error.set(true); },
    });
    effect(() => {
      const d = DEF[this.tarifa()] ?? DEF['3.0TD'];
      untracked(() => { this.mwh.set(d.mwh); this.kw.set(d.kw); this.reparto.set([...d.reparto]); });
    });
    // Primer producto disponible de la tarifa.
    effect(() => { const l = this.productos(); untracked(() => { if (l.length && !l.some(p => p.name === this.producto())) this.producto.set(l[0].name); }); });
  }

  /** Productos de Apolo de la tarifa que admiten fee (sin repetir nombre). */
  readonly productos = computed(() => {
    const t = this.tariffs()?.find(x => x.code === this.tarifa());
    const seen = new Set<string>();
    return (t?.products ?? []).filter(p => p.isAvailable !== false && p.supportsFeeEnergia !== false && !seen.has(p.name) && !!seen.add(p.name));
  });
  /** Precio de referencia de cada producto (energía P1, sin fee) para las tarjetas. */
  readonly precioRef = computed(() => {
    const ts = this.tariffs() ?? [], t = this.tarifa(), omie = this.omie();
    return Object.fromEntries(this.productos().map(p => [p.name, calcularPrecios(ts, t, p.name, 1 as PeriodNumber, omie, 0).base]));
  });
  /** Productos agrupados por tipo: indexados y fijos (Javi, 21-12-2026). */
  readonly grupos = computed(() => [
    { t: 'Indexed', l: 'Indexados', d: 'El precio sigue al mercado (OMIE)' },
    { t: 'Fixed', l: 'Fijos', d: 'Precio cerrado durante el contrato' },
  ].map(g => ({ ...g, ps: this.productos().filter(p => (p.type === 'Indexed' ? 'Indexed' : 'Fixed') === g.t) })).filter(g => g.ps.length));
  readonly tipo = computed(() => this.productos().find(p => p.name === this.producto())?.type ?? 'Fixed');

  private fe(i: number) { return this.modo() === 'periodos' ? this.feeEp()[i] : this.feeE(); }
  private fp(i: number) { return this.modo() === 'periodos' ? this.feePp()[i] : this.feeP(); }

  /** Precio base y oferta por periodo, con las mismas funciones que el comparador. */
  readonly filas = computed(() => {
    const ts = this.tariffs() ?? [], t = this.tarifa(), prod = this.producto(), omie = this.omie();
    return PS.map((p, i) => {
      const e = calcularPrecios(ts, t, prod, p, omie, this.fe(i));
      const k = calcularPotencia(ts, t, p, this.fp(i), prod);
      return { p, i, eBase: e.base, eOferta: e.oferta, feeE: this.fe(i), pBase: k.base, pOferta: k.oferta, feeP: this.fp(i) };
    });
  });

  readonly share = computed(() => this.store.R().share);
  /** Fee efectiva: media ponderada por consumo (energía) en modo por periodo; la potencia, por kW (iguales). */
  readonly feeEMedia = computed(() => {
    if (this.modo() !== 'periodos') return this.feeE();
    const r = this.reparto(), tot = r.reduce((a, b) => a + b, 0) || 1;
    return this.feeEp().reduce((s, f, i) => s + f * (r[i] ?? 0), 0) / tot;
  });
  readonly feePMedia = computed(() => this.modo() !== 'periodos' ? this.feeP() : this.feePp().reduce((a, b) => a + b, 0) / 6);

  /** Comisión anual del cliente tipo: fee energía × % × MWh + fee potencia × 0,5 × kW de los 6 periodos. */
  readonly com = computed(() => this.feeEMedia() * (this.share() / 100) * this.mwh() + this.feePMedia() * COEF_POT * this.kw() * 6);
  readonly factura = computed(() => {
    const r = this.reparto(), tot = r.reduce((a, b) => a + b, 0) || 1;
    return this.filas().reduce((s, f) => s + f.eOferta * this.mwh() * 1000 * (r[f.i] / tot) + f.pOferta * this.kw() * 365, 0);
  });
  readonly facturaBase = computed(() => {
    const r = this.reparto(), tot = r.reduce((a, b) => a + b, 0) || 1;
    return this.filas().reduce((s, f) => s + f.eBase * this.mwh() * 1000 * (r[f.i] / tot) + f.pBase * this.kw() * 365, 0);
  });
  readonly repartoOk = computed(() => Math.abs(this.reparto().reduce((a, b) => a + b, 0) - 100) < 0.01);
  readonly errores = computed(() => {
    const e: string[] = [];
    if (!this.producto()) e.push('Elija un producto base de Apolo');
    const fes = this.modo() === 'periodos' ? this.feeEp() : [this.feeE()];
    const fps = this.modo() === 'periodos' ? this.feePp() : [this.feeP()];
    if (fes.some(f => f < 0 || f > MAX_FEE_E)) e.push(`La fee de energía debe estar entre 0 y ${MAX_FEE_E} €/MWh`);
    if (fps.some(f => f < 0 || f > MAX_FEE_P)) e.push(`La fee de potencia debe estar entre 0 y ${MAX_FEE_P} €/kW·año`);
    if (this.modo() === 'periodos' && !this.repartoOk()) e.push('El reparto del consumo por periodo debe sumar 100 %');
    return e;
  });

  n(v: string): number | null { return v === '' || isNaN(+v) ? null : +v; }
  set(sig: { set: (v: number) => void }, v: string): void { const x = this.n(v); if (x !== null) sig.set(x); }
  setArr(sig: { update: (f: (a: number[]) => number[]) => void }, i: number, v: string): void {
    const x = this.n(v); if (x !== null) sig.update(a => a.map((y, j) => (j === i ? x : y)));
  }
  setModo(m: 'global' | 'periodos'): void {
    if (m === 'periodos' && this.modo() === 'global') { this.feeEp.set(PS.map(() => this.feeE())); this.feePp.set(PS.map(() => this.feeP())); }
    this.modo.set(m);
  }

  enviar(): void {
    if (this.errores().length) return;
    const f = this.filas();
    const nombre = this.nombre().trim() || `${this.marca()} ${this.tarifa()} ${this.producto()}`;
    this.store.enviar(this.marca(), this.tarifa(), nombre, [], {
      producto: this.producto(), tipo: this.tipo(), omie: this.omie(), modo: this.modo(),
      feeE: f.map(x => x.feeE), feeP: f.map(x => x.feeP),
      eBase: f.map(x => x.eBase), eOferta: f.map(x => x.eOferta), pBase: f.map(x => x.pBase), pOferta: f.map(x => x.pOferta),
      mwh: this.mwh(), kw: this.kw(), reparto: this.reparto(), com: this.com(), share: this.share(),
    });
    this.router.navigate(['/dashboard/productos'], { queryParams: { enviado: 1 } });
  }
}
