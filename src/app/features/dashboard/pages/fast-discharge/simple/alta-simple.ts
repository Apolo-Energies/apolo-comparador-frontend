import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * Propuesta de alta simplificada (18-12-2026), para compararla con la actual.
 * Solo maqueta: la lectura de la factura, la consulta del CUPS y el envío usan datos de ejemplo
 * y no llaman a ningún servicio. Nada sale de aquí.
 */
interface Prod { id: string; name: string; kind: string; energy: string; fee: string; bill: number; save: number; }

const DEMO = {
  cups: 'ES0021000000000000AA0F', address: 'Calle de Prueba 1, 2.º B', cp: '46023', city: 'Valencia', province: 'Valencia',
  tariff: '2.0TD', p1: 3.45, p2: 3.45, kwh: 3250, company: 'Comercializadora actual',
  nif: '12345678Z', name: 'Ana', surnames: 'Prueba Ejemplo', email: 'ana.prueba@example.com', phone: '612 345 678',
};
const CPS: Record<string, [string, string]> = { '46023': ['Valencia', 'Valencia'], '28001': ['Madrid', 'Madrid'], '08001': ['Barcelona', 'Barcelona'], '41001': ['Sevilla', 'Sevilla'] };
const BANKS: Record<string, string> = { '2100': 'CaixaBank · CAIXESBBXXX', '0049': 'Santander · BSCHESMMXXX', '0182': 'BBVA · BBVAESMMXXX', '0081': 'Sabadell · BSABESBBXXX' };

@Component({
  selector: 'app-alta-simple',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './alta-simple.html',
})
export class AltaSimplePage {
  readonly steps = ['Cliente y suministro', 'Producto', 'Revisar y enviar'];
  readonly step = signal(0);

  // Cómo empieza
  readonly source = signal<'' | 'factura' | 'cups' | 'manual'>('');
  readonly reading = signal(false);

  // Cliente
  readonly nif = signal(''); readonly name = signal(''); readonly surnames = signal('');
  readonly email = signal(''); readonly phone = signal('');
  readonly known = signal(false);
  readonly company = signal(false);
  readonly otherSigner = signal(false);
  // Suministro
  readonly cups = signal(''); readonly address = signal(''); readonly cp = signal('');
  readonly tariff = signal(''); readonly p1 = signal<number | null>(null); readonly p2 = signal<number | null>(null);
  readonly kwh = signal<number | null>(null);
  // Pago
  readonly iban = signal('');
  readonly sameAddress = signal(true);
  // Producto
  readonly prodId = signal('');
  readonly docsLater = signal(true);

  readonly place = computed(() => CPS[this.cp().trim()] ?? null);
  readonly bank = computed(() => {
    const i = this.iban().replace(/\s/g, '').toUpperCase();
    return i.length >= 8 && i.startsWith('ES') ? (BANKS[i.slice(4, 8)] ?? 'Banco detectado al validar') : '';
  });
  readonly filled = computed(() => !!this.cups());

  readonly products = computed<Prod[]>(() => {
    const k = this.kwh() ?? 3000;
    return [
      { id: 'fijo', name: 'Precio fijo 24 h', kind: 'Fijo', energy: '0,129 €/kWh', fee: 'Comisión 95 €', bill: Math.round(k * 0.129 / 12 + 18), save: 140 },
      { id: 'tramos', name: 'Tres periodos', kind: 'Fijo por horas', energy: '0,162 · 0,121 · 0,089 €/kWh', fee: 'Comisión 110 €', bill: Math.round(k * 0.118 / 12 + 18), save: 185 },
      { id: 'index', name: 'Indexado', kind: 'Mercado', energy: 'OMIE + 0,015 €/kWh', fee: 'Comisión 120 €', bill: Math.round(k * 0.112 / 12 + 18), save: 210 },
    ];
  });
  readonly prod = computed(() => this.products().find(p => p.id === this.prodId()) ?? null);

  /** Simula la lectura de la factura: en local no se llama a ningún servicio. */
  readFactura(): void {
    this.source.set('factura'); this.reading.set(true);
    setTimeout(() => {
      this.fillSupply();
      this.nif.set(DEMO.nif); this.name.set(DEMO.name); this.surnames.set(DEMO.surnames);
      this.reading.set(false);
    }, 900);
  }
  /** Simula la consulta SIPS del CUPS. */
  readCups(): void {
    this.reading.set(true);
    setTimeout(() => { const c = this.cups(); this.fillSupply(); if (c.trim()) this.cups.set(c.trim().toUpperCase()); this.reading.set(false); }, 700);
  }
  private fillSupply(): void {
    this.cups.set(DEMO.cups); this.address.set(DEMO.address); this.cp.set(DEMO.cp);
    this.tariff.set(DEMO.tariff); this.p1.set(DEMO.p1); this.p2.set(DEMO.p2); this.kwh.set(DEMO.kwh);
  }
  /** Simula que el NIF ya es cliente y carga sus datos de contacto. */
  onNif(v: string): void {
    this.nif.set(v);
    const isKnown = v.trim().toUpperCase() === DEMO.nif;
    this.known.set(isKnown);
    if (isKnown) { this.email.set(DEMO.email); this.phone.set(DEMO.phone); if (!this.name()) { this.name.set(DEMO.name); this.surnames.set(DEMO.surnames); } }
  }
  manual(): void { this.source.set('manual'); }

  next(): void { if (this.step() < 2) { this.step.update(s => s + 1); document.querySelector('.fd-main')?.scrollTo({ top: 0 }); } }
  back(): void { if (this.step() > 0) this.step.update(s => s - 1); }
  go(i: number): void { this.step.set(i); }

  fullName(): string { return `${this.name()} ${this.surnames()}`.trim() || '—'; }
  eur(n: number): string { return n.toLocaleString('es-ES') + ' €'; }
}
