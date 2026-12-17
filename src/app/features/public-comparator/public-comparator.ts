import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  OnDestroy,
  PLATFORM_ID,
  signal,
  ViewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComparatorService } from '../../core/services/comparator.service';
import { PublicComparatorService, PublicLeadContact } from '../../core/services/public-comparator.service';
import { ComparatorUploadComponent } from '../dashboard/pages/comparator/components/comparator-upload/comparator-upload';
import { ComparatorModalComponent, PublicLeadState } from '../dashboard/pages/comparator/components/comparator-modal/comparator-modal';
import { OfferRequestWizardComponent } from '../dashboard/pages/comparator/components/offer-request-wizard/offer-request-wizard';
import { BrandLoaderComponent } from '../../shared/components/brand-loader/brand-loader.component';
import { ComparadorFormValue, ComparadorResult, FeeMode, OcrResult } from '../../core/models/comparator.model';
import { ComparadorCompareEvent } from '../dashboard/pages/comparator/comparator-events.model';
import { ComparatorProductsByTariff } from '../dashboard/pages/comparator/comparator-ui.model';
import { environment } from '../../../environments/environment';
import { EFFICIENCY_TIPS_LEAD, pickRandomEfficiencyTip } from '../../shared/constants/efficiency-tips';

// Candidatos a "producto fijo ganador" por tarifa (Renova y entornos sin regla propia). Al recibir
// un OCR se simula el cálculo con cada uno y se ofrece al cliente solo el que produce mayor ahorroEstudio.
const FIXED_CANDIDATES: Record<string, string[]> = {
  '2.0TD': ['Apolo Terra', 'Apolo Polar', 'Apolo Luna'],
  '3.0TD': ['Apolo Terra', 'Apolo Polar', 'Apolo Luna'],
  '6.1TD': ['Apolo Terra', 'Apolo Polar', 'Apolo Luna'],
};

// ── Apolo (web apoloenergies.es) ──────────────────────────────────────────────
// Un único producto por tarifa, con el precio base del panel más un recargo fijo en energía.
// La potencia va sin recargo. Los precios base se leen en vivo del proveedor "Apolo".
const APOLO_PUBLIC_PRODUCT = 'Fijo Fácil';
const APOLO_PUBLIC_TARIFFS = ['2.0TD', '3.0TD', '6.1TD'] as const;
const APOLO_PUBLIC_FEE_ENERGIA_EUR_MWH = 10;

// "Hablar con un comercial": formulario de colaboradores de la web. Los UTM van antes del '#'
// para que Analytics los lea (detrás del fragmento no forman parte de la query).
const COMMERCIAL_CONTACT_URL =
  'https://apoloenergies.es/colaboradores-energeticos/?utm_source=web&utm_medium=boton_comparador&utm_campaign=organic#form_colab';

@Component({
  selector: 'app-public-comparator',
  standalone: true,
  imports: [ComparatorUploadComponent, ComparatorModalComponent, OfferRequestWizardComponent, BrandLoaderComponent],
  templateUrl: './public-comparator.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicComparator implements AfterViewInit, OnDestroy {
  private comparatorService       = inject(ComparatorService);
  private publicComparatorService = inject(PublicComparatorService);
  private platformId              = inject(PLATFORM_ID);

  @ViewChild('root', { static: true }) rootEl!: ElementRef<HTMLElement>;

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.comparatorService.loadTariffsPublic();
      document.body.classList.add('apolo-light');
    }
  }

  readonly loading         = signal(false);
  readonly downloadingType = signal<'contratar' | null>(null);
  readonly modalOpen       = signal(false);
  readonly leadState       = signal<PublicLeadState>('idle');
  readonly result         = signal<ComparadorResult | null>(null);
  readonly ocrResult      = signal<OcrResult | null>(null);
  readonly fileId         = signal<string>('');
  readonly comparisonId   = signal<string>('');
  readonly loaderTitle    = EFFICIENCY_TIPS_LEAD;
  readonly loaderTip      = signal<string>(pickRandomEfficiencyTip());

  // Offer-request wizard state
  readonly wizardOpen      = signal(false);
  readonly wizardTariff    = signal<string | null>(null);
  readonly wizardProduct   = signal<string | null>(null);
  private  wizardSubmitted = signal(false);

  /** Comparador de la web de Apolo: Fijo Fácil + fee fija y modal de captación de colaboradores. */
  readonly isApoloLead   = environment.clientName === 'apolo';
  readonly commercialUrl = COMMERCIAL_CONTACT_URL;

  // Coexpal: solo 'Asociados' (precios fijos cargados en admin). Apolo: Fijo Fácil en cada tarifa
  // donde exista con precio. Resto: el fijo de FIXED_CANDIDATES que más ahorre según el OCR (antes
  // del OCR, el primero como placeholder para que el modal tenga algo que seleccionar).
  readonly productsByTariff = computed<ComparatorProductsByTariff>(() => {
    if (environment.clientName === 'coexpal') {
      return { '2.0TD': ['Asociados'], '3.0TD': ['Asociados'], '6.1TD': ['Asociados'] };
    }
    const tariffsLoaded = this.comparatorService.tariffs().length > 0;
    const result: ComparatorProductsByTariff = {};

    if (this.isApoloLead) {
      for (const tarifa of APOLO_PUBLIC_TARIFFS) {
        if (!tariffsLoaded || this.availableCandidates(tarifa, [APOLO_PUBLIC_PRODUCT]).length > 0) {
          result[tarifa] = [APOLO_PUBLIC_PRODUCT];
        }
      }
      return result;
    }

    const ocr = this.ocrResult();
    for (const [tarifa, todos] of Object.entries(FIXED_CANDIDATES)) {
      const candidatos = tariffsLoaded ? this.availableCandidates(tarifa, todos) : todos;
      if (candidatos.length === 0) continue;
      result[tarifa] = (!ocr || !tariffsLoaded)
        ? [candidatos[0]]
        : [this.pickBestFixedProduct(tarifa, candidatos, ocr)];
    }
    return result;
  });

  readonly tariffs = this.comparatorService.tariffs;

  // ── iframe auto-resize ──────────────────────────────────────────────────
  private resizeObserver?: ResizeObserver;

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    if (typeof ResizeObserver === 'undefined') return;

    this.resizeObserver = new ResizeObserver(() => this.postHeight());
    this.resizeObserver.observe(this.rootEl.nativeElement);
    this.postHeight();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    if (isPlatformBrowser(this.platformId)) {
      document.body.classList.remove('apolo-light');
    }
  }

  private postHeight(): void {
    const height = this.rootEl.nativeElement.scrollHeight;
    window.parent?.postMessage({ type: 'apolo-comparador:resize', height }, '*');
  }

  // Solo candidatos que existen en la tarifa y tienen precio de energía: un producto ausente se
  // calcula con energía a 0 y "ganaría" con un ahorro irreal. No se mira isAvailable: ese flag
  // oculta productos en el comparador de colaboradores, pero el público los usa igualmente.
  private availableCandidates(tarifa: string, candidatos: string[]): string[] {
    const products = this.comparatorService.tariffs().find(t => t.code === tarifa)?.products ?? [];
    return candidatos.filter(nombre => {
      const p = products.find(x => x.name === nombre);
      return !!p && p.periods.some(per => (per.value ?? 0) > 0);
    });
  }

  private pickBestFixedProduct(tarifa: string, candidatos: string[], ocr: OcrResult): string {
    let mejor = candidatos[0];
    let mejorAhorro = -Infinity;
    for (const producto of candidatos) {
      const comisionBase = this.comparatorService.getComisionBase(producto, tarifa);
      const form: ComparadorFormValue = {
        tariff: tarifa,
        producto,
        precioMedio: 0,
        feeEnergia: 0,
        feePotencia: 0,
        comisionEnergia: comisionBase,
      };
      const ahorro = this.comparatorService.calculate(form, ocr).ahorroEstudio;
      if (ahorro > mejorAhorro) {
        mejorAhorro = ahorro;
        mejor = producto;
      }
    }
    return mejor;
  }

  // ── handlers ────────────────────────────────────────────────────────────
  onCompare(event: ComparadorCompareEvent): void {
    this.loaderTip.set(pickRandomEfficiencyTip());
    this.loading.set(true);
    this.result.set(null);
    this.ocrResult.set(null);
    this.comparisonId.set('');

    this.publicComparatorService.upload(event.file).subscribe({
      next: (res) => {
        this.fileId.set(res.fileId);
        this.leadState.set('idle');
        this.ocrResult.set(res.ocrData);
        this.loading.set(false);
        this.modalOpen.set(true);

        this.publicComparatorService
          .register(res.ocrData?.cliente?.cups)
          .subscribe(({ id }) => this.comparisonId.set(id));
      },
      error: () => this.loading.set(false),
    });
  }

  onFormChange(form: ComparadorFormValue): void {
    const ocr = this.ocrResult();
    if (!ocr) return;

    const base = this.comparatorService.getComisionBase(form.producto);
    this.result.set(this.comparatorService.calculate({ ...this.withPublicFees(form), comisionEnergia: base }, ocr));
  }

  onVerComparativa(formValue: ComparadorFormValue): void {
    if (this.downloadingType()) return;
    this.downloadingType.set('contratar');
    this.comparatorService.downloadPublicPdf(
      this.withPublicFees(formValue),
      this.result(),
      this.ocrResult(),
      this.fileId(),
      () => this.downloadingType.set(null),
    );
  }

  /** "Descargar PDF" con datos: el backend registra el lead, avisa a Apolo y devuelve el PDF. */
  onLeadSubmit(event: { contact: PublicLeadContact; formValue: ComparadorFormValue }): void {
    const result = this.result();
    const ocr = this.ocrResult();
    if (!result || !ocr || this.leadState() === 'sending') return;

    this.leadState.set('sending');
    this.comparatorService.downloadPublicLeadPdf(
      this.withPublicFees(event.formValue),
      result,
      ocr,
      this.fileId(),
      event.contact,
      this.comparisonId() || null,
    ).subscribe({
      next: () => this.leadState.set('sent'),
      error: (err: HttpErrorResponse) => this.leadState.set(
        err.status === 429 ? 'rate-limited' : err.status === 400 ? 'invalid' : 'error',
      ),
    });
  }

  /** Clic en "Hablar con un comercial": mismo evento de intención que "Solicitar oferta". */
  onCommercialClick(): void {
    const id = this.comparisonId();
    if (id) {
      this.publicComparatorService.markContratarClicked(id).subscribe();
    }
  }

  // Apolo: los controles de fee están ocultos, así que la fee se fija aquí para que el cálculo y
  // el PDF usen exactamente lo mismo (energía +10 €/MWh, potencia sin recargo, global en P1..P6).
  private withPublicFees(form: ComparadorFormValue): ComparadorFormValue {
    if (!this.isApoloLead) return form;
    return {
      ...form,
      feeEnergia:          APOLO_PUBLIC_FEE_ENERGIA_EUR_MWH,
      feePotencia:         0,
      feeMode:             FeeMode.Global,
      feeEnergiaByPeriod:  undefined,
      feePotenciaByPeriod: undefined,
    };
  }

  onSolicitarOferta(form: ComparadorFormValue): void {
    const id = this.comparisonId();
    if (id) {
      this.publicComparatorService.markContratarClicked(id).subscribe();
    }

    this.wizardTariff.set(form?.tariff || null);
    this.wizardProduct.set(form?.producto || null);
    this.wizardSubmitted.set(false);
    this.modalOpen.set(false);
    this.wizardOpen.set(true);
  }

  onWizardOpenChange(open: boolean): void {
    this.wizardOpen.set(open);
    if (!open && !this.wizardSubmitted() && this.ocrResult()) {
      this.modalOpen.set(true);
    }
  }

  onWizardSubmitted(): void {
    this.wizardSubmitted.set(true);
  }
}
