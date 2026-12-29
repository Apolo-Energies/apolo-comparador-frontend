import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  Injector,
  inject,
  input,
  output,
  PLATFORM_ID,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ButtonComponent, DialogComponent, InputFieldComponent, SelectFieldComponent, SliderComponent } from '@apolo-energies/ui';
import { ApoloIcons, FileDownIcon, FileSpreadsheetIcon, InfoIcon, LightningIcon, SupportIcon, UiIconSource } from '@apolo-energies/icons';
import { ComparadorFormValue, ComparadorResult, FeeMode, OcrResult } from '../../../../../../core/models/comparator.model';
import { ComparadorDownloadEvent } from '../../comparator-events.model';
import { ComparatorProductsByTariff } from '../../comparator-ui.model';
import { Tariff } from '../../../../../../core/models/provider.model';
import { PERIOD_NUMBERS } from '../../../../../../shared/constants/period';
import { FIXED_NO_ADJUSTMENT_MESSAGE, getProductFeeFlags } from '../../../../../../core/helpers/product-fee-flags.utils';
import { ComparatorFormController } from './comparator-form.controller';
import { PublicLeadContact } from '../../../../../../core/services/public-comparator.service';

/** Estado del envío de "Tus datos" (lo gestiona la página; el modal solo lo pinta). */
export type PublicLeadState = 'idle' | 'sending' | 'sent' | 'invalid' | 'error' | 'rate-limited';

type LeadField = 'name' | 'email' | 'phone';

// Mismas reglas que el backend (CreatePublicLeadUseCase) para no mandar nada que vaya a rechazar.
const LEAD_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LEAD_PHONE_CHARS_RE = /^[0-9 ().-]+$/;

/** Prefijos del teléfono de "Tus datos". España primero (público de apoloenergies.es). vw/vh: proporción de la bandera. */
export const LEAD_COUNTRIES = [
  { iso: 'ES', name: 'España',      dial: '+34',  vw: 3,  vh: 2 },
  { iso: 'PT', name: 'Portugal',    dial: '+351', vw: 5,  vh: 3 },
  { iso: 'FR', name: 'Francia',     dial: '+33',  vw: 3,  vh: 2 },
  { iso: 'AD', name: 'Andorra',     dial: '+376', vw: 3,  vh: 2 },
  { iso: 'IT', name: 'Italia',      dial: '+39',  vw: 3,  vh: 2 },
  { iso: 'DE', name: 'Alemania',    dial: '+49',  vw: 5,  vh: 3 },
  { iso: 'GB', name: 'Reino Unido', dial: '+44',  vw: 60, vh: 30 },
] as const;
type LeadCountry = (typeof LEAD_COUNTRIES)[number];
import {
  formatEurValue,
  formatPctValue,
  formatPriceValue,
  getPrecioEnergiaValue,
  getPrecioPotenciaValue,
  rangePctValue,
  truncateValue,
} from './comparator-modal.helpers';

@Component({
  selector: 'app-comparator-modal',
  standalone: true,
  imports: [DialogComponent, SelectFieldComponent, InputFieldComponent, SliderComponent, ButtonComponent, ApoloIcons],
  templateUrl: './comparator-modal.html',
  styleUrls: ['./comparator-dialog.css', './comparator-dialog-cfg.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparatorModalComponent {
  // ── inputs ─────────────────────────────────────────────────────────────────
  /**
   * 'portal': ventana del portal (<dialog> con el diseño «noche»), la usa el comparador interno.
   * 'classic' (por defecto): la ventana de siempre, para /comparador-publico y las landings /:slug,
   * que viven fuera del portal y deben verse igual que antes.
   */
  readonly variant            = input<'classic' | 'portal'>('classic');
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
  /** Estado del envío de "Tus datos" (solo con publicLead). 'sent' vuelve a la vista del resultado. */
  readonly leadState     = input<PublicLeadState>('idle');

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
  /** "Descargar PDF" con los datos del visitante (solo con publicLead). */
  readonly leadSubmit = output<{ contact: PublicLeadContact; formValue: ComparadorFormValue }>();

  // ── icons ──────────────────────────────────────────────────────────────────
  readonly excelIcon:     UiIconSource = { type: 'apolo', icon: FileSpreadsheetIcon, size: 16 };
  readonly pdfIcon:       UiIconSource = { type: 'apolo', icon: FileDownIcon,        size: 16 };
  readonly lightningIcon: UiIconSource = { type: 'apolo', icon: LightningIcon,       size: 36 };
  readonly infoIcon:      UiIconSource = { type: 'apolo', icon: InfoIcon,            size: 16 };
  readonly supportIcon:   UiIconSource = { type: 'apolo', icon: SupportIcon,         size: 16 };

  // ── UI state ───────────────────────────────────────────────────────────────
  readonly periodosOpen = signal(false);

  // ── ventana del portal (<dialog>) ────────────────────────────────────────────
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('portalDialog');

  // ── "Tus datos" (comparador público) ───────────────────────────────────────
  private readonly injector = inject(Injector);
  private readonly leadNameInput = viewChild<ElementRef<HTMLInputElement>>('leadNameInput');
  private readonly downloadPdfButton = viewChild<ElementRef<HTMLButtonElement>>('downloadPdfButton');

  readonly view       = signal<'result' | 'lead'>('result');
  readonly leadName   = signal('');
  readonly leadEmail  = signal('');
  readonly leadPhone  = signal('');
  readonly leadCountries = LEAD_COUNTRIES;
  readonly leadCountry   = signal<LeadCountry>(LEAD_COUNTRIES[0]);
  /** Campos que el visitante ya tocó y dejó (los errores solo se muestran después de interactuar). */
  private readonly leadTouched   = signal<ReadonlySet<LeadField>>(new Set());
  private readonly leadSubmitted = signal(false);

  readonly leadErrors = computed<Partial<Record<LeadField, string>>>(() => {
    const errors: Partial<Record<LeadField, string>> = {};
    const name = this.leadName().trim();
    if (name.length < 2 || name.length > 120) errors.name = 'Escribe tu nombre.';

    const email = this.leadEmail().trim();
    if (!LEAD_EMAIL_RE.test(email) || email.length > 254) errors.email = 'Escribe un correo con el formato nombre@dominio.es.';

    const phone = this.leadPhone().trim();
    const national = phone.replace(/\D/g, '');
    if (this.leadCountry().iso === 'ES') {
      if (!LEAD_PHONE_CHARS_RE.test(phone) || !/^[6789]\d{8}$/.test(national)) {
        errors.phone = 'Escribe un teléfono español de 9 cifras, por ejemplo 600 000 000.';
      }
    } else if (!LEAD_PHONE_CHARS_RE.test(phone) || national.length < 6 || national.length > 12) {
      errors.phone = 'Escribe el número sin el prefijo, de 6 a 12 cifras.';
    }
    return errors;
  });

  readonly leadSending = computed(() => this.leadState() === 'sending');

  readonly leadServerMessage = computed(() => {
    switch (this.leadState()) {
      case 'invalid':      return 'Revisa tus datos e inténtalo de nuevo.';
      case 'rate-limited': return 'Demasiados intentos. Prueba de nuevo en unos minutos.';
      case 'error':        return 'No hemos podido generar el PDF. Inténtalo de nuevo.';
      default:             return null;
    }
  });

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
    // Abre y cierra el <dialog> del portal según `open` (showModal: foco, Esc y fondo inerte del navegador).
    effect(() => {
      const el = this.dialogRef()?.nativeElement;
      const open = this.open();
      if (!el || !this.isBrowser) return;
      if (open && !el.open) el.showModal();
      else if (!open && el.open) el.close();
    });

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
        this.resetLeadForm(ocr.cliente?.titular ?? '');
      });
    });

    // Descarga hecha: vuelve al resultado con el foco en el botón que abrió "Tus datos".
    effect(() => {
      if (this.leadState() !== 'sent') return;
      untracked(() => this.backToResult());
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

  /** Cierre del <dialog> por Esc o por el botón: avisa al padre para que `open` vuelva a false. */
  onDialogClose() {
    if (this.open()) this.openChange.emit(false);
  }

  onDownload(type: 'pdf' | 'excel') {
    if (!this.result()) return;
    this.download.emit({ type, formValue: this.form.buildFormValue() });
  }

  onContratar() {
    this.contratar.emit(this.form.buildFormValue());
  }

  // ── "Tus datos" ────────────────────────────────────────────────────────────

  openLeadForm() {
    if (!this.result()) return;
    this.view.set('lead');
    afterNextRender(() => this.leadNameInput()?.nativeElement.focus(), { injector: this.injector });
  }

  backToResult() {
    this.view.set('result');
    afterNextRender(() => this.downloadPdfButton()?.nativeElement.focus(), { injector: this.injector });
  }

  onLeadInput(field: LeadField, value: string) {
    if (field === 'name') this.leadName.set(value);
    else if (field === 'email') this.leadEmail.set(value);
    else this.leadPhone.set(value);
  }

  onLeadCountryChange(iso: string) {
    const country = LEAD_COUNTRIES.find(c => c.iso === iso);
    if (country) this.leadCountry.set(country);
  }

  /** Si pegan o autocompletan el número con prefijo (+34 600…, 0034 600…), se elige el país y se quita del campo. */
  onLeadPhoneInput(input: HTMLInputElement) {
    let value = input.value;
    const compact = value.replace(/[\s().-]/g, '').replace(/^00/, '+');
    if (compact.startsWith('+')) {
      const match = [...LEAD_COUNTRIES].sort((a, b) => b.dial.length - a.dial.length).find(c => compact.startsWith(c.dial));
      if (match) {
        this.leadCountry.set(match);
        value = compact.slice(match.dial.length);
        input.value = value;
      }
    }
    this.leadPhone.set(value);
  }

  onLeadBlur(field: LeadField) {
    const value = field === 'name' ? this.leadName() : field === 'email' ? this.leadEmail() : this.leadPhone();
    if (!value.trim() || this.leadTouched().has(field)) return;
    this.leadTouched.update(set => new Set(set).add(field));
  }

  /** Error visible del campo: solo tras tocarlo y dejarlo, o tras intentar enviar. */
  leadError(field: LeadField): string | null {
    const shown = this.leadSubmitted() || this.leadTouched().has(field);
    return shown ? (this.leadErrors()[field] ?? null) : null;
  }

  submitLead(event: Event) {
    event.preventDefault();
    if (this.leadSending() || !this.result()) return;
    this.leadSubmitted.set(true);

    const errors = this.leadErrors();
    const firstInvalid = (['name', 'email', 'phone'] as const).find(f => errors[f]);
    if (firstInvalid) {
      (event.target as HTMLFormElement).querySelector<HTMLInputElement>(`[data-lead-field="${firstInvalid}"]`)?.focus();
      return;
    }

    this.leadSubmit.emit({
      contact: {
        name:  this.leadName().trim(),
        email: this.leadEmail().trim(),
        phone: `${this.leadCountry().dial} ${this.leadPhone().replace(/\D/g, '')}`,
      },
      formValue: this.form.buildFormValue(),
    });
  }

  private resetLeadForm(holderName: string) {
    this.view.set('result');
    this.leadName.set(toDisplayName(holderName));
    this.leadEmail.set('');
    this.leadPhone.set('');
    this.leadCountry.set(LEAD_COUNTRIES[0]);
    this.leadTouched.set(new Set());
    this.leadSubmitted.set(false);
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

  /** Periodos de la tabla «Precios ofertados»: la serie más larga entre energía y potencia. */
  readonly pricePeriods = computed(() => {
    const e = this.energiaPeriods(), p = this.potenciaPeriods();
    return e.length >= p.length ? e : p;
  });

  /** Porcentaje con signo menos tipográfico y coma decimal: «−3,5». */
  pct(v: number): string {
    return (v < 0 ? '−' : '') + Math.abs(v).toLocaleString('es-ES', { maximumFractionDigits: 2 });
  }

  /** Tramo recorrido del deslizador (lo pinta .cm-range con --p, como ui-slider). */
  readonly rangePct    = rangePctValue;

  readonly truncate    = truncateValue;
  readonly formatEur   = formatEurValue;
  readonly formatPct   = formatPctValue;
  readonly formatPrice = formatPriceValue;
}

/** "GARCIA LOPEZ, ANA" → "Ana Garcia Lopez" para prerrellenar el nombre con el titular de la factura. */
function toDisplayName(raw: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const comma = clean.indexOf(',');
  const ordered = comma > 0 ? `${clean.slice(comma + 1).trim()} ${clean.slice(0, comma).trim()}`.trim() : clean;
  if (ordered !== ordered.toUpperCase()) return ordered;
  return ordered.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}
