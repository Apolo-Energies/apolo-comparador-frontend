import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthService } from '@apolo-energies/auth';
import { ApoloGasPricing, ComparatorGasService } from '../../../../core/services/comparator-gas.service';
import { GasSipsService } from '../../../../core/services/gas-sips.service';
import { UserService } from '../../../../core/services/user.service';
import { ComparatorEntryComponent } from '../comparator/components/comparator-entry/comparator-entry';
import { BrandModulesService } from '../../../../core/services/brand-modules.service';
import { ComparatorGasModalComponent } from './components/comparator-gas-modal/comparator-gas-modal';
import { LoadingOverlayComponent } from '../../../../shared/components/loading-overlay/loading-overlay.component';
import { BrandLoaderComponent } from '../../../../shared/components/brand-loader/brand-loader.component';
import { ComparadorCompareEvent } from '../comparator/comparator-events.model';
import { ComparadorUser } from '../comparator/comparator-ui.model';
import { GasOcrResult, GasResult } from '../../../../core/models/comparator-gas.model';
import { GasDownloadEvent } from './comparator-gas-events.model';
import { calcularFacturaGas, CalcularFacturaGasOverrides } from './gas-calculator.helpers';
import { GasModalOverrides } from './components/comparator-gas-modal/comparator-gas-modal';
import { environment } from '../../../../../environments/environment';
import { getUserRoles } from '../../../../core/helpers/auth.utils';

@Component({
  selector: 'app-comparator-gas',
  standalone: true,
  imports: [
    ComparatorEntryComponent,
    ComparatorGasModalComponent,
    LoadingOverlayComponent,
    BrandLoaderComponent,
  ],
  templateUrl: './comparator-gas-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparatorGas {
  private readonly auth        = inject(AuthService);
  private readonly gasService  = inject(ComparatorGasService);
  private readonly sipsService = inject(GasSipsService);
  private readonly userService = inject(UserService);
  private readonly platformId  = inject(PLATFORM_ID);
  private readonly brandModules = inject(BrandModulesService);

  readonly isApolo   = environment.clientName === 'apolo';
  readonly loading         = signal(false);
  readonly downloadingType = signal<'pdf' | 'excel' | null>(null);
  readonly modalOpen       = signal(false);
  readonly ocrData   = signal<GasOcrResult | null>(null);
  readonly result    = signal<GasResult | null>(null);
  readonly fileId    = signal<string>('');
  readonly errorMsg  = signal<string | null>(null);
  /** Si /gas/comparison falla, mostramos error en modal en vez de fallback estático. */
  readonly pricingError   = signal<string | null>(null);
  readonly pricingInfo    = signal<ApoloGasPricing | null>(null);
  readonly overrides      = signal<CalcularFacturaGasOverrides | undefined>(undefined);
  /** Override MIBGAS del input del modal. null = usa el del admin/backend. */
  readonly mibgasOverride = signal<number | null>(null);
  readonly selectedUserId = signal<string>('');
  readonly users          = signal<ComparadorUser[]>([]);
  readonly usersLoading   = signal(false);
  /**
   * Consumo anual del CUPS vía SIPS (CNMC). Preferido sobre la proyección de la
   * factura por la estacionalidad del gas (invierno ~5× verano). Fallback a
   * proyección kwh × 365/dias si el CUPS no está en SIPS.
   */
  readonly sipsAnnualKwh = signal(0);

  /** Si SIPS y extrapolación dan 0 (ej. factura de un piso sin consumo real en el periodo),
   *  el modal pide al comercial que introduzca el consumo anual manualmente. */
  readonly awaitingManualConsumption = signal(false);
  readonly manualAnnualKwh           = signal<number | null>(null);

  /** Sugerencia por defecto según el bracket CNMC de la tarifa detectada por OCR. */
  readonly suggestedManualKwh = computed(() => {
    const tarifa = this.ocrData()?.contrato?.tarifa;
    return suggestedKwhFromTarifa(tarifa);
  });

  readonly currentUser = this.auth.currentUser;
  readonly isMaster    = computed(() => getUserRoles(this.currentUser()).includes('Master'));
  /** Pestaña «Historial»: mismo acceso que la ruta comparator/historial (roles + módulo de la marca). */
  readonly canSeeHistory = computed(() =>
    getUserRoles(this.currentUser()).some(r => ['Master', 'Colaborador', 'Colaborador - Referenciador'].includes(r))
    && this.brandModules.brandAllows('history'));

  constructor() {
    if (!isPlatformBrowser(this.platformId)) return;
    if (this.isMaster()) this.loadUsers();
  }

  private loadUsers(): void {
    this.usersLoading.set(true);
    this.userService.getByFilters({ pageSize: 200 }).subscribe({
      next: res => {
        this.users.set(
          res.items.map(u => ({
            id:            u.id,
            name:          u.fullName,
            commissionPct: u.commissions?.find(c => c.isActive)?.commissionType?.percentage ?? null,
          }))
        );
        this.usersLoading.set(false);
      },
      error: () => this.usersLoading.set(false),
    });
  }

  onCompare(event: ComparadorCompareEvent): void {
    this.loading.set(true);
    this.errorMsg.set(null);
    this.pricingError.set(null);
    this.pricingInfo.set(null);
    this.overrides.set(undefined);
    this.mibgasOverride.set(null);
    this.result.set(null);
    this.ocrData.set(null);
    this.sipsAnnualKwh.set(0);
    this.awaitingManualConsumption.set(false);
    this.manualAnnualKwh.set(null);

    const userId = this.isMaster() ? event.userId : '';
    this.selectedUserId.set(userId);

    this.gasService.uploadGas(event.file, userId || undefined).subscribe({
      next: (res) => {
        this.fileId.set(res.fileId);
        this.ocrData.set(res.ocrData);
        this.loading.set(false);
        this.modalOpen.set(true);
        this.loadSipsAnnualKwh(res.ocrData.cliente?.cups);
        this.recompute();
      },
      error: (err) => {
        this.errorMsg.set(err?.error?.message ?? err?.message ?? 'Error al procesar la factura.');
        this.loading.set(false);
      },
    });
  }

  /** Al llegar el SIPS, recomputa: cambia el annualKwh y con eso el bracket RL. */
  private loadSipsAnnualKwh(cups: string | undefined): void {
    if (!cups) return;
    this.sipsService.getByCups(cups).subscribe({
      next: (sips) => {
        this.sipsAnnualKwh.set(sips.annualKwh ?? 0);
        this.recompute();
      },
      error: () => this.sipsAnnualKwh.set(0),
    });
  }

  private recompute(): void {
    const ocr = this.ocrData();
    if (!ocr) return;

    const sipsAnnual = this.sipsAnnualKwh();
    const kwhTotal   = ocr.consumo?.kwh_total ?? 0;
    const dias       = ocr.periodo_facturacion?.numero_dias ?? 0;

    if (sipsAnnual <= 0 && kwhTotal < 0) {
      this.pricingError.set(
        'Esta factura es de abono (consumo negativo). Sube una factura con consumo positivo para generar la comparativa.'
      );
      this.result.set(null);
      return;
    }

    // Prioridad: manual del comercial → SIPS → extrapolación factura.
    const manual     = this.manualAnnualKwh();
    const annualKwh  = manual && manual > 0
      ? manual
      : sipsAnnual > 0
        ? sipsAnnual
        : (dias > 0 ? kwhTotal * (365 / dias) : kwhTotal);

    if (annualKwh <= 0) {
      // Facturas con 0 kWh reales (piso vacío, alta reciente, etc): pedimos el
      // consumo anual al comercial en lugar de mostrar solo error rojo.
      this.awaitingManualConsumption.set(true);
      this.pricingError.set(null);
      this.result.set(null);
      return;
    }
    this.awaitingManualConsumption.set(false);

    const invoiceDate = ocr.periodo_facturacion?.fecha_fin;
    this.gasService.getApoloPricing(annualKwh, this.mibgasOverride(), invoiceDate).subscribe({
      next: (pricing) => {
        if (!pricing) {
          this.pricingError.set('No se pudo calcular el precio Apolo ahora mismo. Reintenta en unos minutos o contacta a soporte.');
          this.pricingInfo.set(null);
          this.result.set(null);
          return;
        }
        this.pricingError.set(null);
        this.pricingInfo.set(pricing);
        this.result.set(calcularFacturaGas(ocr, pricing, annualKwh, this.overrides()));
      },
      error: () => {
        this.pricingError.set('No se pudo calcular el precio Apolo ahora mismo. Reintenta en unos minutos o contacta a soporte.');
        this.pricingInfo.set(null);
        this.result.set(null);
      },
    });
  }

  onDownload(event: GasDownloadEvent): void {
    if (this.downloadingType()) return;
    this.downloadingType.set(event.type);
    this.gasService.download(event.type, this.result(), this.ocrData(), this.fileId(), () => this.downloadingType.set(null));
  }

  // MIBGAS override requiere ida al backend (afecta al pricing base). Los otros
  // sliders (margen fijo, fee energía) solo aplican overrides locales sobre el
  // pricing ya cacheado — más rápido y sin costo de red.
  onOverridesChange(overrides: GasModalOverrides): void {
    this.overrides.set({
      fijoMarginPct:    overrides.fijoMarginPct,
      feeEnergiaEurMwh: overrides.feeEnergiaEurMwh,
    });
    const mibgasChanged = overrides.mibgasOverride !== this.mibgasOverride();
    this.mibgasOverride.set(overrides.mibgasOverride);

    const ocr = this.ocrData();
    if (!ocr) return;

    if (mibgasChanged) {
      this.recompute();
      return;
    }

    const pricing = this.pricingInfo();
    if (!pricing) return;
    const manual = this.manualAnnualKwh();
    const annualKwh = manual && manual > 0
      ? manual
      : this.sipsAnnualKwh() > 0
        ? this.sipsAnnualKwh()
        : ((ocr.periodo_facturacion?.numero_dias ?? 0) > 0
            ? (ocr.consumo?.kwh_total ?? 0) * (365 / (ocr.periodo_facturacion?.numero_dias ?? 30))
            : (ocr.consumo?.kwh_total ?? 0));
    this.result.set(calcularFacturaGas(ocr, pricing, annualKwh, this.overrides()));
  }

  /** Handler del input manual del modal cuando SIPS + extrapolación dan 0. */
  onManualConsumptionSubmit(kwh: number): void {
    if (!Number.isFinite(kwh) || kwh <= 0) return;
    this.manualAnnualKwh.set(Math.round(kwh));
    this.awaitingManualConsumption.set(false);
    this.recompute();
  }
}

/**
 * Sugerencia de consumo anual (kWh) a partir de la tarifa de gas.
 * Bracket CNMC oficial:
 *   RL.1 / TUR.1 (≤ 5.000)               → midpoint 2.500
 *   RL.2 / TUR.2 (5.000 – 15.000)        → midpoint 10.000
 *   RL.3 / TUR.3 (15.000 – 50.000)       → midpoint 32.500
 *   RL.4         (50.000 – 100.000)      → midpoint 75.000
 *   RL.5         (100.000 – 300.000)     → midpoint 200.000
 *   RL.6         (> 300.000)             → default 500.000
 * Devuelve null si la tarifa no se puede clasificar.
 */
function suggestedKwhFromTarifa(tarifa: string | undefined): number | null {
  if (!tarifa) return null;
  const digit = tarifa.match(/[1-6]/)?.[0];
  if (!digit) return null;
  const map: Record<string, number> = {
    '1': 2500,
    '2': 10000,
    '3': 32500,
    '4': 75000,
    '5': 200000,
    '6': 500000,
  };
  return map[digit] ?? null;
}
