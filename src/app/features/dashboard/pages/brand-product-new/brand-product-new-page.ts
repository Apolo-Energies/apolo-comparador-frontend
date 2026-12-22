import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ProductoFeeComponent } from './producto-fee';
import { BrandModulesService } from '../../../../core/services/brand-modules.service';
import { PreciosMbStore } from '../../../../core/pricing/precios-mb.store';
import {
  ClienteTipo, DPE, DPP, KW, NP, TARIFAS, Tarifa, esPorFee, esProvisional, evaluar, eur, fondoCalor, margen, nf,
} from '../../../../core/pricing/precios-mb';

/**
 * Crear producto de la marca blanca (21-12-2026): configurador de precios del prototipo de Javi
 * con el diseño del portal. Se llega desde Productos › Crear producto eligiendo la tarifa
 * (?tarifa=2.0TD|3.0TD|6.1TD). 3.0TD y 6.1TD usan de momento las reglas de 2.0TD (provisional).
 * Al enviar, la propuesta va a Administrador › Marcas blancas › Aprobación de precios. Todo local.
 */
@Component({
  selector: 'app-brand-product-new-page',
  imports: [RouterLink, ProductoFeeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './brand-product-new-page.html',
})
export class BrandProductNewPage {
  private readonly brand = inject(BrandModulesService);
  readonly store = inject(PreciosMbStore);
  private readonly router = inject(Router);
  /** ?tarifa= (withComponentInputBinding). */
  readonly tarifaQ = input<string | undefined>(undefined, { alias: 'tarifa' });
  readonly tarifa = computed<Tarifa>(() => (TARIFAS.find(t => t.id === this.tarifaQ())?.id ?? '2.0TD'));
  readonly provisional = computed(() => esProvisional(this.tarifa()));
  readonly porFee = computed(() => esPorFee(this.tarifa()));
  readonly nombre = signal('');
  readonly nf = nf; readonly eur = eur; readonly KW = KW;

  readonly marca = computed(() => this.brand.config()?.name ?? 'Marca blanca');
  readonly c = signal<ClienteTipo>(this.store.cliente('Marca blanca'));
  /** Un único precio por producto (22-12-2026): se guarda en el nivel central del cliente tipo. */
  readonly I = 1;
  readonly campos = [
    { k: 't' as const, l: 'Energía', u: '€/kWh', d: 3, step: 0.001, min: 0.12, max: 0.22 },
    { k: 'q' as const, l: 'Potencia', u: '€/kW·día', d: 4, step: 0.0005, min: 0.06, max: 0.13 },
  ];
  /** Posición (0–100 %) de un precio en la escala de su barra. */
  pos(k: 't' | 'q', v: number): number {
    const c = this.campos.find(x => x.k === k)!;
    return Math.max(0, Math.min(100, ((v - c.min) / (c.max - c.min)) * 100));
  }
  readonly msg = signal('');

  constructor() {
    effect(() => { const m = this.marca(); untracked(() => this.c.set(this.store.cliente(m))); });
  }

  /** Precio efectivo y evaluación de cada nivel (sin precio propio, el de por defecto). */
  readonly niveles = computed(() => {
    const p = this.store.p(), c = this.c();
    return c.tiers.map((t, i) => {
      const pe = t.t ?? DPE[i], pp = t.q ?? DPP[i], ev = evaluar(pe, pp, p);
      const fe = pe * 1000 * c.mwh, fp = pp * NP * 365 * c.kw, tot = fe + fp;
      return {
        n: t.n, pe, pp, ev, tot,
        sav: c.fact > 0 ? ((c.fact - tot) / c.fact) * 100 : null,
        ct: (margen(c.mwh, c.kw, pe, pp, p) * this.store.R().share) / 100,
      };
    });
  });

  /** El precio único del producto. */
  readonly precio = computed(() => this.niveles()[this.I]);

  readonly avisos = computed(() => {
    const t = this.precio(), c = this.c(), w: string[] = [];
    if (margen(c.mwh, c.kw, t.pe, t.pp, this.store.p()) < 0) w.push('Con este precio, su cliente tipo (mucho consumo y poca potencia) daría pérdida a Apolo: es un perfil de riesgo y en el alta se comprobará el cupo de este tipo de contratos.');
    return w;
  });
  readonly bloqueado = computed(() => !this.precio().ev.ok);

  /** Comisión (€/cliente·año) por consumo (filas, kWh) y potencia (columnas, kW) con el precio elegido. */
  readonly calor = computed(() => {
    const t = this.precio(), p = this.store.p(), sh = this.store.R().share / 100;
    const rows = Array.from({ length: 20 }, (_, i) => KW.map(k => margen(i + 1, k, t.pe, t.pp, p) * sh));
    const a = Math.max(1, ...rows.flat().map(Math.abs));
    return rows.map((r, i) => ({ l: nf((i + 1) * 1000, 0), cells: r.map(x => ({ v: nf(x, 0), bg: fondoCalor(x, a), neg: x < 0 })) }));
  });


  num(v: string): number { return v === '' ? 0 : +v; }
  // Un campo vacío (o a medio escribir) no se aplica, para no saltar el valor mientras se teclea.
  setC(k: 'mwh' | 'kw' | 'fact' | 'ncli', v: string): void { if (v !== '') this.update({ ...this.c(), [k]: this.num(v) }); }
  setPrecio(k: 't' | 'q', v: string): void {
    if (v === '') return;
    const tiers = this.c().tiers.map((t, j) => (j === this.I ? { ...t, [k]: +v } : t));
    this.update({ ...this.c(), tiers });
  }
  private update(c: ClienteTipo): void { this.c.set(c); this.store.setCliente(this.marca(), c); }

  enviar(): void {
    if (this.bloqueado()) return;
    const nombre = this.nombre().trim() || `${this.marca()} ${this.tarifa()}`;
    this.store.enviar(this.marca(), this.tarifa(), nombre, [{ n: 'Precio', pe: this.precio().pe, pp: this.precio().pp }]);
    this.router.navigate(['/dashboard/productos'], { queryParams: { enviado: 1 } });
  }
  restablecer(): void { this.update({ ...this.c(), tiers: this.c().tiers.map(t => ({ ...t, t: null, q: null })) }); this.msg.set(''); }

}
