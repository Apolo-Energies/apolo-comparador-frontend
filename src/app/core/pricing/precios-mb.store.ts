import { Injectable, computed, signal } from '@angular/core';
import { ClienteTipo, ProductoFee, Propuesta, Reglas, RD, SD, Tarifa, snap } from './precios-mb';

const KEY = 'apolo-mb-v7';

/**
 * Estado compartido del configurador (marca blanca y Administrador). En local se guarda en
 * localStorage, así que «Enviar a aprobación» y «Aprobar» funcionan entre las dos vistas del
 * mismo navegador sin tocar el backend.
 */
@Injectable({ providedIn: 'root' })
export class PreciosMbStore {
  readonly R = signal<Reglas>({ ...RD });
  /** Cliente tipo y niveles por marca (slug o nombre). */
  private readonly S = signal<Record<string, ClienteTipo>>({});
  readonly subs = signal<Propuesta[]>([]);

  readonly p = computed(() => snap(this.R()));
  readonly pendientes = computed(() => this.subs().filter(s => s.status === 'pendiente'));

  constructor() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (d) {
        this.R.set({ ...RD, ...(d.R ?? {}) });
        if (d.SB && typeof d.SB === 'object') this.S.set(d.SB);
        if (Array.isArray(d.SUBS)) this.subs.set(d.SUBS);
      }
    } catch { /* sin datos guardados */ }
  }

  cliente(marca: string): ClienteTipo {
    const c = this.S()[marca];
    return c ? { ...SD, ...c, tiers: c.tiers?.length === 3 ? c.tiers : SD.tiers.map(t => ({ ...t })) } : { ...SD, tiers: SD.tiers.map(t => ({ ...t })) };
  }
  setCliente(marca: string, c: ClienteTipo): void { this.S.update(s => ({ ...s, [marca]: c })); this.save(); }
  setR(patch: Partial<Reglas>): void { this.R.update(r => ({ ...r, ...patch })); this.save(); }

  enviar(marca: string, tarifa: Tarifa, nombre: string, tiers: Propuesta['tiers'], fee?: ProductoFee): void {
    this.subs.update(l => [...l, { id: String(Date.now()), tarifa, nombre, fee, brand: marca, date: new Date().toLocaleDateString('es-ES'), status: 'pendiente', comment: '', p: this.p(), tiers }]);
    this.save();
  }
  decidir(id: string, ok: boolean, comment: string): void {
    this.subs.update(l => l.map(s => s.id === id && s.status === 'pendiente'
      ? { ...s, status: ok ? 'aprobada' : 'rechazada', comment: comment.trim(), decided: new Date().toLocaleDateString('es-ES') } : s));
    this.save();
  }

  private save(): void {
    try { localStorage.setItem(KEY, JSON.stringify({ R: this.R(), SB: this.S(), SUBS: this.subs() })); } catch { /* lleno o sin acceso */ }
  }
}
