import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { PreciosMbStore } from '../../../../core/pricing/precios-mb.store';
import {
  KW, MAX_FEE_E, MAX_FEE_P, MIX, Propuesta, Reglas, cartera, consumoFila, etiquetaFila, eur, evaluar, filas, fondoCalor, margen, nf, precioMinimo,
} from '../../../../core/pricing/precios-mb';

/**
 * Aprobación de precios de marcas blancas (Administrador, solo Master). Es la «Vista Apolo» del
 * prototipo de Javi: bandeja de propuestas, precio de referencia y coste, reglas de riesgo y
 * márgenes por perfil. Todo local (localStorage), sin backend.
 */
@Component({
  selector: 'app-brand-prices-page',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './brand-prices-page.html',
})
export class BrandPricesPage {
  readonly store = inject(PreciosMbStore);
  readonly nf = nf; readonly eur = eur; readonly KW = KW;
  readonly verHist = signal(false);
  readonly comentarios: Record<string, string> = {};

  readonly R = this.store.R;
  readonly p = this.store.p;
  readonly hechas = computed(() => this.store.subs().filter(s => s.status !== 'pendiente').slice().reverse());

  readonly ref = computed(() => { const R = this.R(), x = cartera(R.pe, R.pp, this.p()); return { ...x, ok: x.sh <= +R.lim && x.t >= +R.minT }; });
  readonly minimos = computed(() => ({ pe: precioMinimo(this.R(), 'pe'), pp: precioMinimo(this.R(), 'pp') }));

  /** Margen de Apolo por perfil con la referencia, y contratos de la cartera en cada perfil. */
  readonly tablas = computed(() => {
    const R = this.R(), p = this.p(), n = filas(p);
    const vals = Array.from({ length: n }, (_, i) => KW.map(k => margen(consumoFila(i), k, R.pe, R.pp, p)));
    const a = Math.max(1, ...vals.flat().map(Math.abs));
    return vals.map((r, i) => ({
      l: etiquetaFila(i),
      m: r.map(x => ({ v: nf(x, 0), bg: fondoCalor(x, a), neg: x < 0 })),
      c: r.map((x, j) => ({ v: MIX.cnt[i][j] || '', neg: x < 0 && !!MIX.cnt[i][j] })),
    }));
  });

  campos: { k: keyof Reglas; l: string; step: number; grupo: 'ref' | 'reg' }[] = [
    { k: 'pe', l: 'Referencia energía (€/kWh)', step: 0.001, grupo: 'ref' },
    { k: 'pp', l: 'Referencia potencia (€/kW·día, cada periodo)', step: 0.001, grupo: 'ref' },
    { k: 'cob', l: 'Cobertura vigente (€/MWh)', step: 1, grupo: 'ref' },
    { k: 'cE0', l: 'Coste de energía con cobertura 90 (€/MWh)', step: 0.1, grupo: 'ref' },
    { k: 'k', l: 'Sensibilidad: € de coste por € de cobertura', step: 0.01, grupo: 'ref' },
    { k: 'cP', l: 'Coste de potencia (€/kW·año, BOE P1+P2)', step: 0.1, grupo: 'ref' },
    { k: 'lim', l: 'Máximo de contratos en pérdida (%)', step: 1, grupo: 'reg' },
    { k: 'minT', l: 'Margen total mínimo de la cartera (€/año)', step: 1000, grupo: 'reg' },
    { k: 'share', l: 'Parte del margen para la marca blanca (%)', step: 1, grupo: 'reg' },
  ];
  readonly camposRef = this.campos.filter(c => c.grupo === 'ref');
  readonly camposReg = this.campos.filter(c => c.grupo === 'reg');

  setR(k: keyof Reglas, v: string): void { if (v !== '') this.store.setR({ [k]: k === 'mix' ? v : +v } as Partial<Reglas>); }
  valor(k: keyof Reglas): string | number { return this.R()[k]; }

  evs(s: Propuesta) { return s.tiers.map(t => ({ t, ev: evaluar(t.pe, t.pp, s.p) })); }
  readonly PS = [0, 1, 2, 3, 4, 5];
  incumple(s: Propuesta): boolean {
    if (s.fee) return s.fee.feeE.some(f => f < 0 || f > MAX_FEE_E) || s.fee.feeP.some(f => f < 0 || f > MAX_FEE_P);
    return this.evs(s).some(x => !x.ev.ok);
  }
  readonly MAX_E = MAX_FEE_E; readonly MAX_P = MAX_FEE_P;
  cambiado(s: Propuesta): boolean { const R = this.R(); return s.p.cob !== R.cob || s.p.cP !== R.cP; }
  decidir(s: Propuesta, ok: boolean): void { this.store.decidir(s.id, ok, this.comentarios[s.id] ?? ''); }
}
