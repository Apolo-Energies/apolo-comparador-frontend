import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { SignupStore } from '../../signup.store';
import { SIGNUP_API } from '../../signup-api';
import { signerDisplayName } from '../../signup.models';
import { signupErrorMessage } from '../../signup-errors';

@Component({
  selector: 'app-step-done',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe],
  template: `
    <div class="su-fade-in mx-auto max-w-xl pt-4 text-center sm:pt-8">
      <div class="mx-auto flex size-16 items-center justify-center rounded-full bg-success/15 ring-8 ring-success/[0.06]">
        <svg class="size-8 text-success" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
      </div>
      <h1 class="mt-6 text-2xl font-semibold tracking-tight sm:text-3xl">¡Contrato firmado!</h1>
      <p class="mt-2 text-[15px] text-muted-foreground">
        Gracias, {{ store.data().firstName }}. Te hemos enviado una copia firmada y el certificado de evidencias a
        <span class="font-medium text-foreground">{{ store.data().email || store.invitation()?.email }}</span>.
      </p>

      <div class="mt-5 flex items-start gap-3 rounded-xl border border-primary-button/25 bg-primary-button/[0.07] px-4 py-3 text-left text-sm" role="status">
        <svg class="mt-0.5 size-4 shrink-0 text-primary-button" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        <p>
          <span class="font-semibold">Tu alta está en revisión.</span>
          Revisaremos tu documentación y te avisaremos cuando tu alta esté aprobada: el acceso a la plataforma te llegará por email.
        </p>
      </div>

      @if (store.result(); as r) {
        <dl class="su-card mt-8 divide-y divide-border text-left text-sm">
          @if (r.reference) {
            <div class="flex justify-between gap-4 px-5 py-3"><dt class="text-muted-foreground">Referencia</dt><dd class="font-mono font-semibold">{{ r.reference }}</dd></div>
          }
          <div class="flex justify-between gap-4 px-5 py-3"><dt class="text-muted-foreground">Firmante</dt><dd class="truncate text-right">{{ signer() }}</dd></div>
          @if (r.signedAt) {
            <div class="flex justify-between gap-4 px-5 py-3"><dt class="text-muted-foreground">Fecha de firma</dt><dd class="text-right">{{ r.signedAt | date: "d MMM y, HH:mm:ss" }}</dd></div>
          }
          @if (store.contract()?.sha256; as sha) {
            <div class="px-5 py-3">
              <dt class="text-muted-foreground">Huella del documento (SHA-256)</dt>
              <dd class="mt-1 break-all font-mono text-xs text-foreground/90">{{ sha }}</dd>
            </div>
          }
        </dl>

        @if (api.download) {
          <div class="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button type="button" class="su-btn su-btn-primary" [disabled]="!!downloading()" (click)="download('signed')">
              @if (downloading() === 'signed') { <span class="su-spinner"></span> }
              @else { <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/></svg> }
              Descargar contrato firmado
            </button>
            <button type="button" class="su-btn su-btn-secondary" [disabled]="!!downloading()" (click)="download('evidence')">
              @if (downloading() === 'evidence') { <span class="su-spinner"></span> }
              Certificado de evidencias
            </button>
          </div>
          @if (downloadError(); as e) { <p class="su-error mt-3" role="alert">{{ e }}</p> }
        }
        @if (api.isDemo) {
          <p class="mt-3 text-xs text-warning">Modo demostración: no se ha firmado ni enviado nada.</p>
        }
      }

      <div class="su-card mt-8 p-5 text-left">
        <h2 class="text-sm font-semibold">¿Y ahora qué?</h2>
        <ol class="mt-3 space-y-3 text-sm">
          <li class="flex gap-3"><span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">1</span><span>Revisamos tu documentación, normalmente en 24–48 h laborables. Si hay que corregir algún documento, te escribiremos con un enlace para subirlo de nuevo.</span></li>
          <li class="flex gap-3"><span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">2</span><span>Cuando aprobemos tu alta, te enviaremos por email tu acceso a la plataforma de Apolo.</span></li>
          <li class="flex gap-3"><span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">3</span><span>Empiezas a comparar tarifas y a dar de alta clientes.</span></li>
        </ol>
      </div>
    </div>
  `,
})
export class StepDone {
  protected readonly store = inject(SignupStore);
  protected readonly api = inject(SIGNUP_API);
  protected readonly signer = computed(() => signerDisplayName(this.store.data()));
  protected readonly downloading = signal<'signed' | 'evidence' | null>(null);
  protected readonly downloadError = signal<string | null>(null);

  protected async download(kind: 'signed' | 'evidence'): Promise<void> {
    const session = this.store.session();
    if (!this.api.download || !session || this.downloading()) return;
    this.downloading.set(kind);
    this.downloadError.set(null);
    try {
      await this.api.download(session, kind, this.store.result()?.reference || null);
    } catch (e) {
      this.downloadError.set(signupErrorMessage(e, 'No hemos podido descargar el documento. Inténtalo de nuevo en unos minutos.'));
    } finally {
      this.downloading.set(null);
    }
  }
}
