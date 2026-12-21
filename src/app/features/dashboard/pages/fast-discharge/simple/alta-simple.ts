import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { AuthService } from '@apolo-energies/auth';
import { ProviderService } from '../../../../../core/services/provider.service';
import { CommissionService } from '../../../../../core/services/commission.service';
import { Product as ApoloProduct, Provider } from '../../../../../core/models/provider.model';
import { getProductFeeFlags } from '../../../../../core/helpers/product-fee-flags.utils';
import { FLAT_COMMISSION_PRODUCTS } from '../../../../../shared/constants/flat-commission-products';
import { buildPriceTable, computeCalcFull, computeCommissionBase, computeCommissionEnergy, computeCommissionPotencia, findProductCommissionPercentage } from '../pages/select-product/select-product.helpers';

/**
 * Propuesta de alta simplificada (18-12-2026), para compararla con la actual.
 * La lectura de la factura y la consulta del CUPS usan datos de ejemplo y el envío está desactivado.
 * Los productos sí son los de Apolo, del backend local (misma llamada que el alta actual).
 */
export type TipoProducto = 'Indexado' | 'Fijo' | 'Mixto';
/** El backend solo distingue Fixed/Indexed; los mixtos se reconocen por el nombre. */
export function tipoDe(p: ApoloProduct): TipoProducto {
  if (/mixt|h[ií]brid/i.test(p.name)) return 'Mixto';
  return p.type === 'Indexed' ? 'Indexado' : 'Fijo';
}

const DEMO = {
  cups: 'ES0021000000000000AA0F', address: 'Calle de Prueba 1, 2.º B', cp: '46023', city: 'Valencia', province: 'Valencia',
  tariff: '2.0TD', p1: 3.45, p2: 3.45, kwh: 3250, company: 'Comercializadora actual',
  nif: '12345678Z', name: 'Ana', surnames: 'Prueba Ejemplo', email: 'ana.prueba@example.com', phone: '612 345 678',
};
const CPS: Record<string, [string, string]> = { '46023': ['Valencia', 'Valencia'], '28001': ['Madrid', 'Madrid'], '08001': ['Barcelona', 'Barcelona'], '41001': ['Sevilla', 'Sevilla'] };
const BANKS: Record<string, string> = { '2100': 'CaixaBank · CAIXESBBXXX', '0049': 'Santander · BSCHESMMXXX', '0182': 'BBVA · BBVAESMMXXX', '0081': 'Sabadell · BSABESBBXXX' };

@Component({
  selector: 'app-alta-simple',
  imports: [RouterLink, NgTemplateOutlet, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './alta-simple.html',
})
export class AltaSimplePage {
  readonly steps = ['Suministro', 'Cliente', 'Producto', 'Documentación', 'Revisar y enviar'];
  readonly last = this.steps.length - 1;
  private readonly providerService = inject(ProviderService);
  private readonly commissionService = inject(CommissionService);
  constructor() {
    const id = inject(AuthService).currentUser()?.id;
    if (id) this.commissionService.load(String(id));
  }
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
  readonly repDni = signal(''); readonly repName = signal('');
  // Suministro
  readonly cups = signal(''); readonly address = signal(''); readonly cp = signal('');
  readonly tariff = signal(''); readonly p1 = signal<number | null>(null); readonly p2 = signal<number | null>(null);
  readonly kwh = signal<number | null>(null);
  // Pago
  readonly iban = signal('');
  readonly sameAddress = signal(true);
  // Producto
  readonly prodId = signal('');
  readonly docsLater = signal(false);

  readonly place = computed(() => CPS[this.cp().trim()] ?? null);
  readonly bank = computed(() => {
    const i = this.iban().replace(/\s/g, '').toUpperCase();
    return i.length >= 8 && i.startsWith('ES') ? (BANKS[i.slice(4, 8)] ?? 'Banco detectado al validar') : '';
  });
  readonly filled = computed(() => !!this.cups());

  // ── Productos de Apolo (backend local) ───────────────────────────────────
  readonly provider = toSignal<Provider | null | 'error'>(this.providerService.getByUser().pipe(catchError(() => of('error' as const))), { initialValue: null });
  readonly tariffs = computed(() => { const p = this.provider(); return p && p !== 'error' ? p.tariffs : []; });
  readonly tariffCodes = computed(() => this.tariffs().map(t => t.code));
  readonly tipo = signal<TipoProducto>('Indexado');
  readonly tipos: TipoProducto[] = ['Indexado', 'Fijo', 'Mixto'];
  readonly feeEnergia = signal(5);
  readonly feePotencia = signal(1);
  readonly omie = computed(() => { const p = this.provider(); return p && p !== 'error' && p.priceMedioOmie ? Math.round(p.priceMedioOmie.avgEurMwh) : 60; });

  private readonly tariffProducts = computed(() =>
    (this.tariffs().find(t => t.code === (this.tariff() || '2.0TD'))?.products ?? []).filter(p => p.isAvailable !== false));
  readonly countByTipo = computed(() => {
    const c: Record<TipoProducto, number> = { Indexado: 0, Fijo: 0, Mixto: 0 };
    this.tariffProducts().forEach(p => c[tipoDe(p)]++);
    return c;
  });
  readonly products = computed(() => this.tariffProducts().filter(p => tipoDe(p) === this.tipo()));
  readonly prod = computed(() => this.tariffProducts().find(p => String(p.id) === this.prodId()) ?? null);
  readonly fees = computed(() => this.prod() ? getProductFeeFlags(this.tariffs(), this.tariff() || '2.0TD', this.prod()!.name) : { supportsFeeEnergia: false, supportsFeePotencia: false });

  private readonly kwhByPeriod = computed(() => { const k = this.kwh() ?? 3000; return [k * 0.29, k * 0.25, k * 0.46, 0, 0, 0]; });
  private readonly kwByPeriod = computed(() => [this.p1() ?? 3.45, this.p2() ?? 3.45, 0, 0, 0, 0]);
  private commBase(name: string): number {
    const pct = findProductCommissionPercentage(this.tariffs(), this.tariff() || '2.0TD', name);
    return computeCommissionBase(pct, FLAT_COMMISSION_PRODUCTS[name], this.commissionService.commission() || 0);
  }
  /** Factura anual y comisión de un producto con los fees elegidos (o los que admite). */
  calc(p: ApoloProduct): { bill: number; comm: number } {
    const code = this.tariff() || '2.0TD';
    const f = getProductFeeFlags(this.tariffs(), code, p.name);
    const fe = f.supportsFeeEnergia ? this.feeEnergia() : 0, fp = f.supportsFeePotencia ? this.feePotencia() : 0;
    const base = this.commBase(p.name), flat = FLAT_COMMISSION_PRODUCTS[p.name] !== undefined;
    const full = computeCalcFull({ tariffs: this.tariffs(), code, name: p.name, omiePrice: this.omie(), feeEnergia: fe, feePotencia: fp, commBase: base, annualKwhByPeriod: this.kwhByPeriod(), contractedKwByPeriod: this.kwByPeriod() });
    const kwh = this.kwhByPeriod().reduce((a, b) => a + b, 0), kw = this.kwByPeriod().reduce((a, b) => a + b, 0);
    const comm = computeCommissionEnergy(flat, base, fe, kwh) + (flat ? 0 : computeCommissionPotencia(flat, base, fp, kw));
    return { bill: full?.result?.totalOferta ?? 0, comm };
  }
  readonly sel = computed(() => { const p = this.prod(); this.feeEnergia(); this.feePotencia(); return p ? this.calc(p) : null; });
  /** Variantes de diseño del paso Producto, para comparar (21-12-2026). */
  readonly pvs = [
    { id: 'lista', label: 'Lista' }, { id: 'tarjetas', label: 'Tarjetas' },
    { id: 'tabla', label: 'Comparativa' }, { id: 'detalle', label: 'Detalle' },
  ] as const;
  readonly pv = signal<'lista' | 'tarjetas' | 'tabla' | 'detalle'>('lista');
  readonly priceRows = computed(() => {
    const p = this.prod(); if (!p) return [];
    const code = this.tariff() || '2.0TD', f = this.fees();
    return buildPriceTable(computeCalcFull({ tariffs: this.tariffs(), code, name: p.name, omiePrice: this.omie(),
      feeEnergia: f.supportsFeeEnergia ? this.feeEnergia() : 0, feePotencia: f.supportsFeePotencia ? this.feePotencia() : 0,
      commBase: this.commBase(p.name), annualKwhByPeriod: this.kwhByPeriod(), contractedKwByPeriod: this.kwByPeriod() }));
  });
  /** Para la comparativa: el más barato y el de más comisión del tipo elegido. */
  readonly best = computed(() => {
    const rows = this.products().map(p => ({ id: String(p.id), ...this.calc(p) }));
    if (!rows.length) return { cheap: '', comm: '' };
    return { cheap: rows.reduce((a, b) => (b.bill < a.bill ? b : a)).id, comm: rows.reduce((a, b) => (b.comm > a.comm ? b : a)).id };
  });
  feeOk(p: ApoloProduct): boolean { return p.supportsFeeEnergia !== false || p.supportsFeePotencia !== false; }
  eur0(n: number): string { return Math.round(n).toLocaleString('es-ES') + ' €'; }
  pickTipo(t: TipoProducto): void { this.tipo.set(t); if (this.prod() && tipoDe(this.prod()!) !== t) this.prodId.set(''); }

  // ── Documentación ───────────────────────────────────────────────────────
  readonly docs = computed(() => this.company()
    ? ['DNI del representante (anverso)', 'DNI del representante (reverso)', 'CIF de la empresa', 'Escrituras o poderes', 'Factura reciente']
    : ['DNI (anverso)', 'DNI (reverso)', 'Factura reciente']);
  readonly docFiles = signal<Record<string, string>>({});
  docName(d: string): string { return d === 'Factura reciente' && this.file() ? this.file()!.name : (this.docFiles()[d] ?? ''); }
  onDoc(d: string, e: Event): void {
    const input = e.target as HTMLInputElement; const f = input.files?.[0]; if (!f) return;
    this.docFiles.update(m => ({ ...m, [d]: f.name })); input.value = '';
  }
  readonly docsDone = computed(() => this.docs().filter(d => this.docName(d)).length);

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

  next(): void { if (this.step() < this.last) { this.step.update(s => s + 1); document.querySelector('.fd-main')?.scrollTo({ top: 0 }); } }
  back(): void { if (this.step() > 0) this.step.update(s => s - 1); }
  /** Al pasar a empresa, la persona que ya había (p. ej. el titular de la factura) pasa a ser el representante legal. */
  setCompany(on: boolean): void {
    if (on === this.company()) return;
    if (on) {
      if (this.nif() || this.name()) { this.repDni.set(this.nif()); this.repName.set(this.fullName() === '—' ? '' : this.fullName()); }
      this.nif.set(''); this.name.set(''); this.surnames.set(''); this.known.set(false);
    } else {
      if (this.repDni() || this.repName()) { this.nif.set(this.repDni()); const [n, ...r] = this.repName().split(' '); this.name.set(n ?? ''); this.surnames.set(r.join(' ')); }
      this.repDni.set(''); this.repName.set('');
    }
    this.company.set(on);
  }
  go(i: number): void { this.step.set(i); }

  fullName(): string { return `${this.name()} ${this.surnames()}`.trim() || '—'; }
  eur(n: number): string { return n.toLocaleString('es-ES') + ' €'; }
}
