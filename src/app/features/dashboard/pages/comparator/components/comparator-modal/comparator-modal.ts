import {
  ChangeDetectionStrategy,
  Component,
  effect,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { ButtonComponent, DialogComponent, InputFieldComponent, SelectFieldComponent, SliderComponent } from '@apolo-energies/ui';
import { ApoloIcons, FileDownIcon, FileSpreadsheetIcon, InfoIcon, LightningIcon, SupportIcon, UiIconSource } from '@apolo-energies/icons';
import { ComparadorFormValue, ComparadorResult, FeeMode, OcrResult } from '../../../../../../core/models/comparator.model';
import { ComparadorDownloadEvent } from '../../comparator-events.model';
import { ComparatorProductsByTariff } from '../../comparator-ui.model';
import { Tariff } from '../../../../../../core/models/provider.model';
import { PERIOD_NUMBERS } from '../../../../../../shared/constants/period';
import { FIXED_NO_ADJUSTMENT_MESSAGE, getProductFeeFlags } from '../../../../../../core/helpers/product-fee-flags.utils';
import { ComparatorFormController } from './comparator-form.controller';
import {
  formatEurValue,
  formatPctValue,
  formatPriceValue,
  getPrecioEnergiaValue,
  getPrecioPotenciaValue,
  truncateValue,
} from './comparator-modal.helpers';

@Component({
  selector: 'app-comparator-modal',
  standalone: true,
  imports: [DialogComponent, SelectFieldComponent, InputFieldComponent, SliderComponent, ButtonComponent, ApoloIcons],
  templateUrl: './comparator-modal.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparatorModalComponent {
  // ── inputs ─────────────────────────────────────────────────────────────────
  readonly open               = input(false);
  readonly ocrResult          = input<OcrResult | null>(null);
  readonly productsByTariff   = input<ComparatorProductsByTariff>({});
  /** Catálogo completo (con Product.supportsFeeEnergia/supportsFeePotencia) para resolver el bloqueo de fee. */
  readonly tariffs            = input<Tariff[]>([]);
  readonly isReferrer         = input(false);
  readonly comisionBase       = input(0);
  readonly referrerDefaultFee = input(0.3);
  readonly avgOmiePrice       = input<number | null>(null);
  /** Texto bajo "Precio medio OMIE": de qué período sale el valor precargado. */
  readonly omieHint           = input<string | null>(null);
  readonly maxFeeEnergia      = input(30);
  readonly maxFeePotencia     = input(5);
  readonly result             = input<ComparadorResult | null>(null);
  readonly downloadingType    = input<'pdf' | 'excel' | 'contratar' | null>(null);

  // ── visibility flags (default = current private behavior) ──────────────────
  readonly showPrecioMedio      = input(true);
  readonly showFeeEnergia       = input(true);
  readonly showFeePotencia      = input(true);
  readonly showComisionCard     = input(true);
  readonly showExcelButton      = input(true);
  readonly showContratarButton  = input(false);
  readonly showProductoSelector = input(true);

  // ── comparador público de la web (captación de colaboradores) ───────────────
  /**
   * Modo de /comparador-publico: textos de "precios base", bloque "Pruébalo con tu fee" con el
   * enlace al comercial y pie con solo "Ver comparativa". En false (comparador interno y
   * landings /:slug) el modal queda exactamente como antes.
   */
  readonly publicLead    = input(false);
  /** Destino de "Hablar con un comercial" (solo con publicLead). Navega la página que contiene el iframe. */
  readonly commercialUrl = input('');

  // ── button labels / variants ───────────────────────────────────────────────
  readonly contratarButtonLabel   = input<string>('Contratar Apolo');
  readonly pdfButtonLabel         = input<string>('Descargar PDF');
  readonly contratarButtonVariant = input<'default' | 'secondary'>('secondary');
  readonly pdfButtonVariant       = input<'default' | 'secondary'>('default');

  // ── outputs ────────────────────────────────────────────────────────────────
  readonly openChange = output<boolean>();
  readonly formChange = output<ComparadorFormValue>();
  readonly download   = output<ComparadorDownloadEvent>();
  readonly contratar  = output<ComparadorFormValue>();
  /** Clic en "Hablar con un comercial" (para el tracking del embudo; la navegación la hace el enlace). */
  readonly commercialClick = output<void>();

  // ── icons ──────────────────────────────────────────────────────────────────
  readonly excelIcon:     UiIconSource = { type: 'apolo', icon: FileSpreadsheetIcon, size: 16 };
  readonly pdfIcon:       UiIconSource = { type: 'apolo', icon: FileDownIcon,        size: 16 };
  readonly lightningIcon: UiIconSource = { type: 'apolo', icon: LightningIcon,       size: 36 };
  readonly infoIcon:      UiIconSource = { type: 'apolo', icon: InfoIcon,            size: 16 };
  readonly supportIcon:   UiIconSource = { type: 'apolo', icon: SupportIcon,         size: 16 };

  // ── UI state ───────────────────────────────────────────────────────────────
  readonly periodosOpen = signal(false);

  // ── form (tariff / producto / fees / comisión) ──────────────────────────────
  private readonly form = new ComparatorFormController({
    productsByTariff: () => this.productsByTariff(),
    getProductFlags:  (tariff, producto) => getProductFeeFlags(this.tariffs(), tariff, producto),
    isReferrer:       () => this.isReferrer(),
    comisionBase:     () => this.comisionBase(),
    onChange:         () => this.emitFormChange(),
  });

  readonly tariff              = this.form.tariff;
  readonly producto            = this.form.producto;
  readonly precioMedio         = this.form.precioMedio;
  readonly feeEnergia          = this.form.feeEnergia;
  readonly feePotencia         = this.form.feePotencia;
  readonly comisionEnergia     = this.form.comisionEnergia;
  readonly feeMode             = this.form.feeMode;
  readonly feeEnergiaByPeriod  = this.form.feeEnergiaByPeriod;
  readonly feePotenciaByPeriod = this.form.feePotenciaByPeriod;

  readonly energiaPeriods     = this.form.energiaPeriods;
  readonly potenciaPeriods    = this.form.potenciaPeriods;
  readonly energiaGridClass   = this.form.energiaGridClass;
  readonly potenciaGridClass  = this.form.potenciaGridClass;

  readonly hasEnergiaOverrides   = this.form.hasEnergiaOverrides;
  readonly hasPotenciaOverrides  = this.form.hasPotenciaOverrides;
  readonly hasPerPeriodOverrides = this.form.hasPerPeriodOverrides;

  readonly tarifaOptions   = this.form.tarifaOptions;
  readonly productoOptions = this.form.productoOptions;
  readonly isFeeEnergiaBlocked  = this.form.isFeeEnergiaBlocked;
  readonly isFeePotenciaBlocked = this.form.isFeePotenciaBlocked;
  readonly showFixedNoAdjustmentNotice = this.form.showFixedNoAdjustmentNotice;

  readonly effectiveComision = this.form.effectiveComision;

  // Expongo el enum a la template para poder hacer feeMode() === FeeMode.Global.
  protected readonly FeeMode = FeeMode;
  readonly fixedNoAdjustmentMessage = FIXED_NO_ADJUSTMENT_MESSAGE;

  constructor() {
    effect(() => {
      const ocr = this.ocrResult();
      if (!ocr) return;
      untracked(() => {
        const tarifas  = Object.keys(this.productsByTariff());
        const ocrTarifa = ocr.contrato?.tarifa ?? '';
        const tariff   = tarifas.includes(ocrTarifa) ? ocrTarifa : (tarifas[0] ?? '');
        // Con selector visible no se auto-selecciona producto: el colaborador lo elige a mano antes
        // de calcular. Sin selector (comparadores públicos) nadie puede elegirlo, así que se toma el
        // producto que ofrece la tarifa; si no, se calcularía sin producto (energía a 0, ahorro irreal).
        const producto = this.showProductoSelector() ? '' : (this.productsByTariff()[tariff]?.[0] ?? '');
        this.form.reset(tariff, producto, this.referrerDefaultFee(), this.avgOmiePrice() ?? 0);
        this.emitFormChange();
      });
    });

    effect(() => {
      const base = this.comisionBase();
      untracked(() => this.form.syncComisionBase(base));
    }, { allowSignalWrites: true });
  }

  // ── form handlers (delegados a ComparatorFormController) ────────────────────

  onTariffChange(value: string) { this.form.onTariffChange(value); }
  onProductoChange(value: string) { this.form.onProductoChange(value); }
  onPrecioMedioChange(value: string) { this.form.onPrecioMedioChange(value); }
  onFeeEnergiaChange(value: number) { this.form.onFeeEnergiaChange(value); }
  onFeePotenciaChange(value: number) { this.form.onFeePotenciaChange(value); }
  onFeeModeChange(mode: FeeMode) { this.form.onFeeModeChange(mode); }
  onFeeEnergiaPeriodChange(index: number, raw: string | number) { this.form.onFeeEnergiaPeriodChange(index, raw); }
  onFeePotenciaPeriodChange(index: number, raw: string | number) { this.form.onFeePotenciaPeriodChange(index, raw); }
  resetFeeEnergiaOverrides() { this.form.resetFeeEnergiaOverrides(); }
  resetFeePotenciaOverrides() { this.form.resetFeePotenciaOverrides(); }
  onComisionEnergiaChange(value: string) { this.form.onComisionEnergiaChange(value); }

  // ── actions ────────────────────────────────────────────────────────────────

  close() {
    this.openChange.emit(false);
  }

  onDownload(type: 'pdf' | 'excel') {
    if (!this.result()) return;
    this.download.emit({ type, formValue: this.form.buildFormValue() });
  }

  onContratar() {
    this.contratar.emit(this.form.buildFormValue());
  }

  private emitFormChange() {
    this.formChange.emit(this.form.buildFormValue());
  }

  // ── formatting ─────────────────────────────────────────────────────────────

  readonly PERIODOS = PERIOD_NUMBERS;

  getPrecioEnergia(periodos: { periodo: number | string; precioEnergiaOferta?: number }[], p: number): string {
    return getPrecioEnergiaValue(periodos, p);
  }

  getPrecioPotencia(periodos: { periodo: number | string; precioPotenciaOferta?: number }[], p: number): string {
    return getPrecioPotenciaValue(periodos, p);
  }

  readonly truncate    = truncateValue;
  readonly formatEur   = formatEurValue;
  readonly formatPct   = formatPctValue;
  readonly formatPrice = formatPriceValue;
}
