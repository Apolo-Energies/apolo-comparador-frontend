import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SignupStore } from '../../signup.store';
import { OtpPanel } from '../../components/otp-panel';

@Component({
  selector: 'app-step-verify',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OtpPanel],
  template: `
    <div class="su-fade-in mx-auto max-w-2xl">
      <header class="mb-8">
        <h1 class="text-2xl font-semibold tracking-tight sm:text-[28px]">Verifica tu email</h1>
        <p class="mt-2 text-[15px] leading-relaxed text-muted-foreground">
          Así comprobamos que eres tú quien firma. Además, es donde te enviaremos el contrato firmado.
        </p>
      </header>

      <app-otp-panel channel="email" title="Email" [target]="store.data().email"
                     [alreadyVerified]="store.emailVerified()" (verified)="store.emailVerified.set(true)" />

      <p class="mt-5 text-sm text-muted-foreground">
        ¿No es tu email o no te llega el código? Revisa la carpeta de spam o
        <button type="button" class="font-medium text-primary-button hover:underline" (click)="store.goTo('data')">corrígelo aquí</button>.
      </p>

      <div class="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" class="su-btn su-btn-ghost" (click)="store.goTo('documents')">
          <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>
          Volver
        </button>
        <button type="button" class="su-btn su-btn-primary w-full sm:w-auto" [disabled]="!store.emailVerified()" (click)="store.goTo('review')">
          Ver mi contrato
          <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
        </button>
      </div>
    </div>
  `,
})
export class StepVerify {
  protected readonly store = inject(SignupStore);
}
