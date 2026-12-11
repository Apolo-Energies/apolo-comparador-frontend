import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { SignupStore } from '../../signup.store';
import { SIGNUP_API } from '../../signup-api';
import { SignupApiError } from '../../signup-errors';
import { signerDisplayName } from '../../signup.models';
import { SignaturePad } from '../../components/signature-pad';
import { OtpPanel } from '../../components/otp-panel';

const SIGNING_STAGES = [
  'Registrando tu firma',
  'Añadiendo el sello de tiempo',
  'Sellando el documento',
  'Guardando el expediente',
];

/** Tamaño máximo de la imagen de firma que acepta el backend (≈500 KB en data URL). */
const MAX_SIGNATURE_DATA_URL = 500 * 1024;

const GENERIC_ERROR = 'No hemos podido completar la firma. No se ha firmado nada: inténtalo de nuevo.';

@Component({
  selector: 'app-step-sign',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SignaturePad, OtpPanel],
  templateUrl: './step-sign.html',
})
export class StepSign {
  protected readonly store = inject(SignupStore);
  private readonly api = inject(SIGNUP_API);
  private readonly pad = viewChild.required(SignaturePad);

  protected readonly signer = computed(() => signerDisplayName(this.store.data()));
  protected readonly shortHash = computed(() => {
    const h = this.store.contract()?.sha256 ?? '';
    return `${h.slice(0, 8)}…${h.slice(-8)}`;
  });

  protected readonly hasSignature = signal(false);
  protected readonly otpCode = signal<string | null>(null);
  /** Cambiarlo vuelve a crear el panel OTP (p. ej. si el código ya no vale al firmar). */
  protected readonly otpKey = signal(0);
  protected readonly signing = signal(false);
  protected readonly stage = signal(0);
  protected readonly error = signal<string | null>(null);
  protected readonly stages = SIGNING_STAGES;

  protected readonly canSign = computed(() => this.hasSignature() && !!this.otpCode() && !this.signing());

  protected async sign(): Promise<void> {
    const contract = this.store.contract();
    const session = this.store.session();
    const png = this.pad().toPng();
    const code = this.otpCode();
    if (!contract || !session || !png || !code) return;
    if (png.length > MAX_SIGNATURE_DATA_URL) {
      this.error.set('La firma es demasiado compleja. Bórrala y vuelve a firmar con un trazo más sencillo.');
      return;
    }

    this.signing.set(true);
    this.error.set(null);
    this.stage.set(0);
    const ticker = setInterval(() => this.stage.update(s => Math.min(s + 1, this.stages.length - 1)), 650);
    try {
      const result = await this.api.sign(session, {
        documentSha256: contract.sha256,
        signaturePng: png,
        otpCode: code,
        consents: this.store.consents(),
        signatureStats: this.pad().stats(),
      });
      this.stage.set(this.stages.length);
      this.store.result.set(result);
      setTimeout(() => this.store.goTo('done'), 400);
    } catch (e) {
      this.signing.set(false);
      this.handleError(e);
    } finally {
      clearInterval(ticker);
    }
  }

  private handleError(e: unknown): void {
    if (!(e instanceof SignupApiError)) { this.error.set(GENERIC_ERROR); return; }
    switch (e.code) {
      case 'documentChanged':
        this.store.restartReview();
        return;
      case 'invalidLink':
        this.store.blockWith('invalidInvitation');
        return;
      case 'badCode':
      case 'validation':
        this.resetOtp();
        break;
    }
    this.error.set(e.message);
  }

  private resetOtp(): void {
    this.otpCode.set(null);
    this.otpKey.update(k => k + 1);
  }
}
