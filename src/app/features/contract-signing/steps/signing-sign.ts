import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { SignaturePad } from '../../collaborator-signup/components/signature-pad';
import { OtpPanel } from '../../collaborator-signup/components/otp-panel';
import { ContractSigningStore } from '../contract-signing.store';

const SIGNING_STAGES = [
  'Registrando tu firma',
  'Incorporándola al contrato',
  'Sellando el documento',
  'Guardando el expediente',
];

/** Tamaño máximo de la imagen de firma que acepta el backend (≈500 KB en data URL). */
const MAX_SIGNATURE_DATA_URL = 500 * 1024;

@Component({
  selector: 'app-signing-sign',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SignaturePad, OtpPanel],
  templateUrl: './signing-sign.html',
})
export class SigningSign {
  protected readonly store = inject(ContractSigningStore);
  private readonly pad = viewChild.required(SignaturePad);

  protected readonly info = this.store.info;
  protected readonly shortHash = computed(() => {
    const h = this.store.document()?.sha256 ?? '';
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
    const png = this.pad().toPng();
    const code = this.otpCode();
    if (!png || !code || !this.store.document()) return;
    if (png.length > MAX_SIGNATURE_DATA_URL) {
      this.error.set('La firma es demasiado compleja. Bórrala y vuelve a firmar con un trazo más sencillo.');
      return;
    }

    this.signing.set(true);
    this.error.set(null);
    this.stage.set(0);
    const ticker = setInterval(() => this.stage.update(s => Math.min(s + 1, this.stages.length - 1)), 700);
    try {
      const outcome = await this.store.sign({ signaturePng: png, otpCode: code, signatureStats: this.pad().stats() });
      switch (outcome) {
        case 'ok':
          this.stage.set(this.stages.length);
          setTimeout(() => { this.store.view.set('done'); window.scrollTo({ top: 0, behavior: 'smooth' }); }, 400);
          return;
        case 'documentChanged':
          // El store ya ha recargado el documento y vuelto a la revisión.
          return;
        case 'badCode':
          this.resetOtp();
          this.error.set('El código de firma ha caducado o ya no es válido. Pide uno nuevo y vuelve a firmar. No se ha firmado nada.');
          break;
        default:
          this.error.set('No hemos podido completar la firma. No se ha firmado nada: inténtalo de nuevo.');
      }
      this.signing.set(false);
    } finally {
      clearInterval(ticker);
    }
  }

  private resetOtp(): void {
    this.otpCode.set(null);
    this.otpKey.update(k => k + 1);
  }
}
