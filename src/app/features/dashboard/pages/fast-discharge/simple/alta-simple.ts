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
  readonly source = signal<'' | 'factura' | 'cups'>('');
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

  // Carga automatizada: el archivo se elige o se arrastra y se ve cómo se lee.
  // En esta propuesta el archivo no sale del navegador: la lectura usa datos de ejemplo.
  readonly stage = signal<'idle' | 'subiendo' | 'leyendo' | 'done'>('idle');
  readonly file = signal<{ name: string; size: string } | null>(null);
  readonly progress = signal(0);
  readonly found = signal(0);
  readonly dragOver = signal(false);
  readonly fileError = signal('');
  readonly readSteps = ['Buscando el CUPS', 'Titular y dirección', 'Tarifa y potencias', 'Consumo del último año'];
  private timers: ReturnType<typeof setTimeout>[] = [];

  chooseFactura(): void { this.source.set('factura'); }

  onDrop(e: DragEvent): void {
    e.preventDefault(); this.dragOver.set(false);
    const f = e.dataTransfer?.files?.[0]; if (f) this.onFile(f);
  }
  onPick(e: Event): void {
    const input = e.target as HTMLInputElement; const f = input.files?.[0];
    if (f) this.onFile(f); input.value = '';
  }
  onFile(f: File): void {
    const okType = /pdf|jpe?g|png|webp/i.test(f.type) || /\.(pdf|jpe?g|png|webp)$/i.test(f.name);
    if (!okType) { this.fileError.set('Ese archivo no vale. Sube un PDF o una foto (JPG, PNG o WEBP).'); return; }
    if (f.size > 10 * 1024 * 1024) { this.fileError.set('El archivo pesa más de 10 MB.'); return; }
    this.fileError.set('');
    this.clearTimers();
    const kb = f.size / 1024;
    this.file.set({ name: f.name, size: kb > 1024 ? (kb / 1024).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(kb)) + ' KB' });
    this.stage.set('subiendo'); this.progress.set(0); this.found.set(0);
    for (let i = 1; i <= 10; i++) this.timers.push(setTimeout(() => this.progress.set(i * 10), i * 110));
    this.timers.push(setTimeout(() => {
      this.stage.set('leyendo');
      this.readSteps.forEach((_, i) => this.timers.push(setTimeout(() => this.found.set(i + 1), (i + 1) * 650)));
      this.timers.push(setTimeout(() => {
        this.fillSupply();
        this.nif.set(DEMO.nif); this.name.set(DEMO.name); this.surnames.set(DEMO.surnames);
        this.stage.set('done');
      }, this.readSteps.length * 650 + 400));
    }, 1250));
  }
  removeFile(): void {
    this.clearTimers();
    this.file.set(null); this.stage.set('idle'); this.progress.set(0); this.found.set(0);
    this.cups.set(''); this.address.set(''); this.cp.set(''); this.tariff.set(''); this.p1.set(null); this.p2.set(null); this.kwh.set(null);
    this.nif.set(''); this.name.set(''); this.surnames.set('');
  }
  private clearTimers(): void { this.timers.forEach(clearTimeout); this.timers = []; }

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

  next(): void { if (this.step() < 2) { this.step.update(s => s + 1); document.querySelector('.fd-main')?.scrollTo({ top: 0 }); } }
  back(): void { if (this.step() > 0) this.step.update(s => s - 1); }
  go(i: number): void { this.step.set(i); }

  fullName(): string { return `${this.name()} ${this.surnames()}`.trim() || '—'; }
  eur(n: number): string { return n.toLocaleString('es-ES') + ' €'; }
}
