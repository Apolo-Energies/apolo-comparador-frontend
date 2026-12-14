import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, ViewEncapsulation, inject, input } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { environment } from '../../../environments/environment';
import { ContractSigningStore } from './contract-signing.store';
import { provideSigningOtpPort } from './signing-otp-port';
import { SigningReview } from './steps/signing-review';
import { SigningSign } from './steps/signing-sign';
import { SigningDone } from './steps/signing-done';
import { SigningBlocked } from './steps/signing-blocked';

const STEPS = [
  { key: 'review', label: 'Revisa el contrato' },
  { key: 'sign',   label: 'Firma' },
] as const;

/**
 * Página pública de firma de un contrato de colaborador: /firmar-contrato/:contractId?token=…
 * Revisión del PDF congelado (huella SHA-256 + consentimientos) → firma manuscrita + código por
 * email → contrato firmado. Reutiliza los componentes y estilos (su-*) del asistente de alta.
 */
@Component({
  selector: 'app-contract-signing-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SigningReview, SigningSign, SigningDone, SigningBlocked],
  providers: [ContractSigningStore, provideSigningOtpPort()],
  templateUrl: './contract-signing-page.html',
  styleUrl: '../collaborator-signup/collaborator-signup.css',
  encapsulation: ViewEncapsulation.None,
})
export class ContractSigningPage implements OnInit {
  /** Parámetro de ruta y query param (withComponentInputBinding). */
  readonly contractId = input('');
  readonly token = input('');

  protected readonly store = inject(ContractSigningStore);
  protected readonly steps = STEPS;
  protected readonly logoUrl = environment.logoUrl;
  protected readonly year = new Date().getFullYear();

  constructor() {
    inject(Title).setTitle('Firma de contrato · Apolo Energies');
    // El enlace lleva el token de firma: que no viaje como Referer a ningún otro sitio.
    const meta = inject(Meta);
    meta.updateTag({ name: 'referrer', content: 'no-referrer' });
    inject(DestroyRef).onDestroy(() => meta.removeTag("name='referrer'"));
  }

  ngOnInit(): void {
    void this.store.init(this.contractId() ?? '', this.token() ?? '');
  }

  protected stepIndex(): number {
    return this.store.view() === 'sign' ? 1 : 0;
  }
}
