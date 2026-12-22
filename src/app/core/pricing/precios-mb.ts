/**
 * Configurador de precios de marca blanca (2.0TD). Pasado al portal desde el prototipo de Javi
 * (configurador-precios-marca-blanca.html, 21-12-2026) con las mismas fórmulas y datos.
 * Solo local: propuestas, referencia y reglas se guardan en localStorage (en producción irían
 * al servidor). Los valores marcados [SUPUESTO] en el prototipo siguen por validar con los socios.
 */

/** Contratos de la cartera 2.0TD de Apolo por consumo (filas: 1..20 MWh y >20) y potencia (1..15 kW). */
export const MIX = {
  cnt: [[5, 43, 42, 77, 32, 48, 11, 4, 4, 10, 8, 0, 1, 6, 1], [2, 7, 17, 80, 43, 51, 40, 2, 5, 8, 23, 1, 1, 1, 0], [1, 2, 18, 62, 46, 65, 21, 2, 2, 12, 18, 1, 1, 2, 1], [0, 2, 11, 49, 45, 66, 14, 4, 5, 8, 13, 0, 0, 4, 1], [0, 1, 4, 34, 35, 32, 9, 4, 3, 4, 6, 0, 0, 6, 0], [0, 1, 3, 13, 14, 27, 18, 0, 6, 12, 8, 1, 1, 4, 0], [0, 0, 3, 7, 16, 31, 8, 5, 4, 7, 4, 1, 0, 5, 2], [0, 0, 2, 8, 11, 4, 4, 0, 1, 6, 0, 2, 0, 2, 3], [0, 0, 0, 1, 3, 11, 3, 3, 4, 4, 1, 0, 1, 1, 2], [0, 0, 0, 1, 6, 8, 2, 2, 2, 1, 0, 1, 1, 5, 2], [0, 0, 0, 4, 1, 5, 0, 2, 3, 6, 2, 1, 0, 4, 0], [0, 0, 0, 0, 3, 5, 0, 0, 1, 2, 6, 1, 0, 4, 0], [0, 0, 0, 0, 3, 2, 4, 0, 0, 5, 2, 0, 0, 5, 1], [0, 0, 0, 3, 0, 1, 2, 1, 1, 0, 1, 0, 1, 2, 2], [0, 0, 0, 0, 1, 1, 2, 2, 0, 5, 1, 0, 0, 0, 4], [0, 0, 0, 0, 0, 1, 2, 1, 1, 1, 4, 0, 0, 1, 1], [0, 0, 0, 0, 2, 1, 1, 0, 1, 3, 4, 0, 1, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 0, 3, 1], [0, 0, 0, 0, 1, 0, 0, 0, 1, 3, 0, 0, 2, 4, 1], [0, 0, 0, 0, 0, 0, 1, 0, 1, 4, 0, 1, 0, 3, 0], [0, 0, 0, 0, 2, 1, 5, 1, 1, 28, 11, 4, 2, 38, 22]],
  /** Consumo medio (MWh) de los contratos de más de 20 MWh. */
  cm: 31.27,
};
/** Periodos de potencia en 2.0TD. */
export const NP = 2;
export const KW = Array.from({ length: 15 }, (_, j) => j + 1);

export interface Reglas {
  pe: number; pp: number; cE0: number; cob: number; k: number; cP: number;
  lim: number; minT: number; share: number; mix: 'todos' | 'tabla';
}
export const RD: Reglas = { pe: 0.149, pp: 0.09, cE0: 181.293, cob: 90, k: 1.199, cP: 28.43, lim: 15, minT: 0, share: 65, mix: 'todos' };
/** Precios por defecto de cada nivel (baja, media, alta). */
export const DPE = [0.158, 0.163, 0.169];
export const DPP = [0.09, 0.0927, 0.0955];

export interface Nivel { n: string; t: number | null; q: number | null }
export interface ClienteTipo { mwh: number; kw: number; fact: number; ncli: number; tiers: Nivel[] }
export const SD: ClienteTipo = {
  mwh: 3, kw: 4.6, fact: 0, ncli: 100,
  tiers: [{ n: 'Comisión baja', t: null, q: null }, { n: 'Comisión media', t: null, q: null }, { n: 'Comisión alta', t: null, q: null }],
};

/** Parámetros congelados en el momento del envío de una propuesta. */
export interface Snap { cE: number; cob: number; cP: number; share: number; lim: number; minT: number; mix: 'todos' | 'tabla' }
export type EstadoPropuesta = 'pendiente' | 'aprobada' | 'rechazada';
export type Tarifa = '2.0TD' | '3.0TD' | '6.1TD';
export const TARIFAS: { id: Tarifa; l: string; d: string }[] = [
  { id: '2.0TD', l: '2.0TD', d: 'Hogares y pymes hasta 15 kW' },
  { id: '3.0TD', l: '3.0TD', d: 'Más de 15 kW en baja tensión' },
  { id: '6.1TD', l: '6.1TD', d: 'Alta tensión (1 a 30 kV)' },
];
/** 3.0TD y 6.1TD no usan los tres niveles: precio base de un producto de Apolo + fee (como el comparador). */
export const esPorFee = (t: Tarifa) => t !== '2.0TD';
/** Ya no hay tarifas provisionales (3.0TD y 6.1TD usan precio base + fee desde el 21-12-2026). */
export const esProvisional = (_t: Tarifa) => false;

/** Límites de fee del comparador (comparator-modal: maxFeeEnergia 30, maxFeePotencia 5). */
export const MAX_FEE_E = 30;
export const MAX_FEE_P = 5;
/** Coeficiente de la fee de potencia en la comisión (calculator-commission.helpers). */
export const COEF_POT = 0.5;

/** Producto 3.0TD/6.1TD: producto base de Apolo + fee de energía (€/MWh) y potencia (€/kW·año). */
export interface ProductoFee {
  producto: string; tipo: 'Fixed' | 'Indexed'; omie: number;
  modo: 'global' | 'periodos';
  feeE: number[]; feeP: number[];
  /** Precios por periodo P1..P6: base y oferta (energía €/kWh, potencia €/kW·día). */
  eBase: number[]; eOferta: number[]; pBase: number[]; pOferta: number[];
  /** Cliente tipo y resultado al enviar. */
  mwh: number; kw: number; reparto: number[]; com: number; share: number;
}

export interface Propuesta {
  /** Tarifa y nombre del producto (las propuestas antiguas sin ellos se leen como 2.0TD). */
  tarifa?: Tarifa; nombre?: string;
  /** Solo 3.0TD/6.1TD (precio base + fee); en ese caso `tiers` va vacío. */
  fee?: ProductoFee;
  id: string; brand: string; date: string; status: EstadoPropuesta; comment: string; decided?: string;
  p: Snap; tiers: { n: string; pe: number; pp: number }[];
}

export const costeEnergia = (r: Reglas) => +r.cE0 + +r.k * (+r.cob - 90);
export const snap = (r: Reglas): Snap => ({ cE: costeEnergia(r), cob: r.cob, cP: r.cP, share: r.share, lim: r.lim, minT: r.minT, mix: r.mix });

/** Margen anual de Apolo (€) de un cliente con C MWh y P kW a esos precios. */
export const margen = (C: number, P: number, pe: number, pp: number, p: Snap) => (pe * 1000 - p.cE) * C + (pp * NP * 365 - p.cP) * P;
export const filas = (p: Snap) => (p.mix === 'tabla' ? 20 : 21);
export const consumoFila = (i: number) => (i < 20 ? i + 1 : MIX.cm);
export const etiquetaFila = (i: number) => (i < 20 ? nf((i + 1) * 1000, 0) : '>20.000');

export function cartera(pe: number, pp: number, p: Snap) {
  let n = 0, neg = 0, t = 0;
  for (let i = 0; i < filas(p); i++) for (let j = 0; j < 15; j++) {
    const k = MIX.cnt[i][j]; if (!k) continue;
    const m = margen(consumoFila(i), j + 1, pe, pp, p);
    n += k; if (m < 0) neg += k; t += k * m;
  }
  return { n, neg, sh: n ? (neg / n) * 100 : 0, t };
}

export interface Evaluacion { avg: number; sh: number; neg: number; n: number; tot: number; com: number; apolo: number; apoloTot: number; ok: boolean; msg: string[] }
export function evaluar(pe: number, pp: number, p: Snap): Evaluacion {
  const x = cartera(pe, pp, p), avg = x.t / x.n, sh = +p.share / 100, msg: string[] = [];
  if (avg < 0) msg.push('Con estos precios la comisión saldría negativa: suba el precio de energía o el de potencia');
  else if (x.sh > +p.lim) msg.push(`Con estos precios el ${nf(x.sh, 1)} % de los contratos de una cartera como la de Apolo perdería dinero (máximo ${nf(+p.lim, 0)} %): suba el precio de energía o el de potencia`);
  else if (x.t < +p.minT) msg.push('El margen total de la cartera no llega al mínimo exigido por Apolo');
  return { avg, sh: x.sh, neg: x.neg, n: x.n, tot: x.t, com: avg * sh, apolo: avg * (1 - sh), apoloTot: x.t * (1 - sh), ok: msg.length === 0, msg };
}
const cumple = (pe: number, pp: number, p: Snap) => { const x = cartera(pe, pp, p); return x.sh <= +p.lim && x.t >= +p.minT && x.t >= 0; };

/** Precio mínimo (energía o potencia, con el otro en la referencia) que cumple las reglas. */
export function precioMinimo(r: Reglas, which: 'pe' | 'pp'): number {
  const p = snap(r); let lo = 0, hi = 1;
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; (which === 'pe' ? cumple(mid, r.pp, p) : cumple(r.pe, mid, p)) ? (hi = mid) : (lo = mid); }
  return hi;
}

export const nf = (v: number, d = 2) => Number.isFinite(v)
  ? v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' } as unknown as Intl.NumberFormatOptions) : '—';
export const eur = (v: number) => nf(v, 0) + ' €';

/** Fondo de una celda de la tabla de calor: gris de la tinta si gana, rojo si pierde. */
export const fondoCalor = (x: number, a: number) => x >= 0
  ? `color-mix(in srgb, var(--n-strong) ${Math.round((x / a) * 28)}%, transparent)`
  : `color-mix(in srgb, var(--n-red) ${Math.round(Math.min(60, (-x / a) * 45 + 12))}%, transparent)`;

/** Filas para pegar en la hoja ENERGY_EXPERT (una por nivel). */
export function filasEnergyExpert(s: Propuesta): string {
  const h = ['NOMBRE DE LA OFERTA', 'TIPO', 'TARIFA', 'COSTES REE', 'FNEE', 'PERDIDAS', 'ATR', 'EN1', 'EN2', 'EN3', 'EN4', 'EN5', 'EN6', 'POT1', 'POT2', 'POT3', 'POT4', 'POT5', 'POT6', 'COM COMERCIAL EN', '% COMISION EN', 'COM COMERCIAL POT', '% COMISION POT', 'CUOTA FIJA', 'OBSERVACIONES'];
  const fx = (v: number, d: number) => v.toFixed(d).replace('.', ',');
  return h.join('\t') + '\n' + s.tiers.map(t => {
    const ev = evaluar(t.pe, t.pp, s.p);
    return [`MB ${s.brand} ${s.tarifa ?? '2.0TD'} ${t.n}`, 'FIJO', s.tarifa ?? '2.0TD', 'SI', '', 'SI', 'SI', fx(t.pe, 6), fx(t.pe, 6), fx(t.pe, 6), '', '', '', fx(t.pp, 6), fx(t.pp, 6), '', '', '', '', '0', '0', '0', '0', '0',
      `Marca blanca aprobada. Comisión ${s.p.share} % del margen medio (${fx(ev.com, 0)} €/cliente·año), se liquida aparte [mapeo de columnas por validar]`].join('\t');
  }).join('\n');
}
