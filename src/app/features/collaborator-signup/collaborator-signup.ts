import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, ViewEncapsulation, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { environment } from '../../../environments/environment';
import { SignupStep } from './signup.models';
import { SignupStore } from './signup.store';
import { SIGNUP_API, provideSignupApi, provideSignupOtpPort } from './signup-api';
import { SignupBlocked } from './components/signup-blocked';
import { StepPreview } from './steps/step-preview/step-preview';
import { StepData } from './steps/step-data/step-data';
import { StepDocuments } from './steps/step-documents/step-documents';
import { StepVerify } from './steps/step-verify/step-verify';
import { StepReview } from './steps/step-review/step-review';
import { StepSign } from './steps/step-sign/step-sign';
import { StepDone } from './steps/step-done/step-done';
import { SignupCorrections } from './review/signup-corrections';
import { SignupReviewStatus } from './review/signup-review-status';

/**
 * Asistente público de alta y firma del contrato de colaborador: /alta-colaborador?invitacion=…
 * Con invitación: leer el contrato en blanco → datos → documentación → contrato → firma (el enlace ya prueba el email).
 * Con ?demo=1 (sin invitación): flujo simulado, incluida la verificación del email por OTP.
 * Tras firmar, Apolo revisa la documentación antes de dar el acceso: si la invitación trae `review`,
 * se muestra su estado (corregir documentos rechazados, en revisión o aprobada).
 */
@Component({
  selector: 'app-collaborator-signup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SignupBlocked, StepPreview, StepData, StepDocuments, StepVerify, StepReview, StepSign, StepDone,
    SignupCorrections, SignupReviewStatus,
  ],
  providers: [SignupStore, provideSignupApi(), provideSignupOtpPort()],
  templateUrl: './collaborator-signup.html',
  styleUrl: './collaborator-signup.css',
  encapsulation: ViewEncapsulation.None,
})
export class CollaboratorSignup implements OnInit, OnDestroy {
  protected readonly store = inject(SignupStore);
  protected readonly api = inject(SIGNUP_API);
  protected readonly logoUrl = environment.logoUrl;
  protected readonly year = new Date().getFullYear();

  constructor() {
    inject(Title).setTitle('Alta de colaborador · Apolo Energies');
    // El enlace lleva el token de la invitación: que no viaje como Referer a ningún otro sitio.
    const meta = inject(Meta);
    meta.updateTag({ name: 'referrer', content: 'no-referrer' });
    inject(DestroyRef).onDestroy(() => meta.removeTag("name='referrer'"));
  }

  ngOnInit(): void {
    void this.store.init(this.api);
  }

  protected visit(step: SignupStep): void {
    if (this.store.canVisit(step) && step !== this.store.step()) this.store.goTo(step);
  }

  ngOnDestroy(): void {
    this.store.dispose();
  }
}
