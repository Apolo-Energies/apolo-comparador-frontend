import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ProviderService } from '../../../../../../core/services/provider.service';
import { GasApoloProductService } from '../../../../../../core/services/gas-apolo-product.service';
import { Product, Provider, Tariff } from '../../../../../../core/models/provider.model';
import { TARIFF_PROVIDER_ID } from '../../support-page.helpers';
import { saveBlob } from '../../../../../../core/helpers/download.utils';

type Kind = 'luz' | 'gas';
interface TariffGroup { code: string; tariff: Tariff; products: Product[] }

const TYPE_GROUPS = [
  { type: 'Fixed',   label: 'Fijo',     plural: 'fijos',     hint: 'El precio de la energía no cambia durante el contrato.' },
  { type: 'Indexed', label: 'Indexado', plural: 'indexados', hint: 'El precio sigue al mercado mayorista (OMIE) cada hora.' },
  { type: 'Mixed',   label: 'Mixto',    plural: 'mixtos',    hint: 'Una parte a precio fijo y otra indexada al mercado.' },
] as const;

/**
 * Tarifas activas de Apolo leídas de la BD:
 * - `GET /provider/tariffs`: tarifas de acceso con sus productos (luz y gas);
 * - `GET /gas-apolo-products`: margen de los productos de gas.
 * Si gas responde 403, la cuenta no tiene gas de Apolo: se muestra «sin tarifas de gas».
 */
@Component({
  selector: 'app-support-tariffs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './support-tariffs.html',
  styleUrl: './support-tariffs.css',
})
export class SupportTariffsComponent {
  private readonly providerService = inject(ProviderService);
  private readonly gasProducts     = inject(GasApoloProductService);

  readonly kind = input.required<Kind>();
  /** Pide abrir la pestaña de ticket. */
  readonly ticket = output<void>();
  /** Pide abrir la vista previa del PDF. */
  readonly preview = output<void>();

  readonly provider     = signal<Provider | null>(null);
  readonly tariffsError = signal(false);
  readonly gasMargins   = signal<Record<number, number>>({});
  /** 'denied' = 403: la cuenta no tiene productos de gas de Apolo. */
  readonly gasState     = signal<'loading' | 'ok' | 'denied' | 'error'>('loading');
  readonly tariffCode   = signal('');
  readonly downloading  = signal<'' | 'pdf' | 'excel'>('');
  readonly downloadError = signal(false);

  readonly loading = computed(() =>
    !this.tariffsError() && (!this.provider() || (this.kind() === 'gas' && this.gasState() === 'loading')));

  /** Tarifas de acceso del tipo pedido con solo sus productos activos. */
  readonly tariffGroups = computed<TariffGroup[]>(() => {
    const kind = this.kind();
    const prov = this.provider();
    if (!prov) return [];
    if (kind === 'gas' && this.gasState() === 'denied') return [];
    return prov.tariffs
      .filter(t => (kind === 'gas') === /^GAS|^RL/i.test(t.code))
      .map(t => ({ code: t.code, tariff: t, products: t.products.filter(p => p.isAvailable) }))
      .filter(g => g.products.length > 0);
  });
  readonly activeGroup = computed<TariffGroup | null>(() => {
    const gs = this.tariffGroups();
    return gs.find(g => g.code === this.tariffCode()) ?? gs[0] ?? null;
  });
  readonly shownProducts = computed(() => this.activeGroup()?.products ?? []);
  readonly periodList = computed(() => {
    const g = this.activeGroup();
    const n = Math.max(0, ...(g?.products.map(p => p.periods.length) ?? [0]));
    return Array.from({ length: n }, (_, i) => 'P' + (i + 1));
  });
  readonly boePowers = computed(() => {
    const per = this.activeGroup()?.tariff.boePowers?.[0]?.periods ?? [];
    return [...per].sort((a, b) => a.period.localeCompare(b.period));
  });
  /** Productos de la tarifa elegida, separados en Fijo, Indexado y Mixto. */
  readonly typeGroups = computed(() => {
    const ps = this.shownProducts();
    return TYPE_GROUPS.map(g => ({ ...g, products: ps.filter(p => (p.type as string) === g.type) }));
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.tariffsError.set(false);
    this.providerService.getByUser().subscribe({
      next: p => this.provider.set(p),
      error: () => this.tariffsError.set(true),
    });
    this.gasState.set('loading');
    this.gasProducts.list().subscribe({
      next: list => {
        this.gasMargins.set(Object.fromEntries(list.map(g => [g.productId, g.marginEurPerMwh])));
        this.gasState.set('ok');
      },
      // 403: sin gas de Apolo (se trata como lista vacía). Otro error: solo falta el margen.
      error: (err: HttpErrorResponse) => this.gasState.set(err.status === 403 ? 'denied' : 'error'),
    });
  }

  energy(p: Product, per: string): number | null { return p.periods.find(x => x.period === per)?.value ?? null; }
  hasOwnPower(p: Product): boolean { return (p.powerPeriods ?? []).some(x => x.value > 0); }
  fmt(v: number | null, d = 6): string {
    return v === null ? '—' : v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  ownPowerText(p: Product): string {
    return (p.powerPeriods ?? []).filter(x => x.value > 0).map(x => `${x.period} ${this.fmt(x.value)}`).join(' · ');
  }
  gasMargin(p: Product): string {
    const m = this.gasMargins()[p.id];
    return m ? this.fmt(m, 2) + ' €/MWh' : '—';
  }
  typeLabel(t: string): string { return t === 'Indexed' ? 'Indexado' : t === 'Fixed' ? 'Fijo' : t === 'Mixed' ? 'Mixto' : t; }
  fees(p: Product): string {
    const e = p.supportsFeeEnergia, w = p.supportsFeePotencia;
    return e && w ? 'Energía y potencia' : e ? 'Energía' : w ? 'Potencia' : 'Sin fee';
  }

  download(kind: 'pdf' | 'excel'): void {
    if (this.downloading()) return;
    this.downloading.set(kind);
    this.downloadError.set(false);
    const req = kind === 'pdf'
      ? this.providerService.downloadTariffPdf(TARIFF_PROVIDER_ID)
      : this.providerService.downloadExcel(TARIFF_PROVIDER_ID);
    req.subscribe({
      next: blob => {
        saveBlob(blob, kind === 'pdf' ? 'tarifas-luz-apolo.pdf' : 'tarifas-luz-apolo.xlsx');
        this.downloading.set('');
      },
      error: () => { this.downloading.set(''); this.downloadError.set(true); },
    });
  }
}
