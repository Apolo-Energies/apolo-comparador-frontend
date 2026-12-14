import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SignupStore } from '../signup.store';
import { SIGNUP_API } from '../signup-api';
import { signupErrorMessage } from '../signup-errors';

/**
 * Estado del alta ya enviada: correcciones recibidas, en revisión o aprobada.
 * Hasta que Apolo la aprueba el colaborador no tiene acceso; al aprobarla le llega el email de acceso.
 */
@Component({
  selector: 'app-signup-review-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @let screen = store.reviewScreen();
    @let approved = screen === 'approved';
    <div class="su-fade-in mx-auto max-w-lg pt-4 text-center sm:pt-10">
      <div class="mx-auto flex size-16 items-center justify-center rounded-full ring-8"
           [class]="screen === 'inReview' ? 'bg-primary-button/15 text-primary-button ring-primary-button/[0.06]' : 'bg-success/15 text-success ring-success/[0.06]'">
        @if (screen === 'inReview') {
          <svg class="size-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        } @else {
          <svg class="size-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
        }
      </div>

      @switch (screen) {
        @case ('correctionsSent') {
          <h1 class="mt-6 text-2xl font-semibold tracking-tight">Gracias, revisaremos tus documentos</h1>
          <p class="mt-2 text-[15px] leading-relaxed text-muted-foreground">
            Hemos recibido la documentación corregida. La revisaremos y te avisaremos por email a
            <span class="font-medium text-foreground">{{ email() }}</span> cuando tu alta esté aprobada.
          </p>
        }
        @case ('approved') {
          <h1 class="mt-6 text-2xl font-semibold tracking-tight">Tu alta está aprobada</h1>
          <p class="mt-2 text-[15px] leading-relaxed text-muted-foreground">
            Ya formas parte de la red de colaboradores de Apolo Energies. Revisa tu email
            (<span class="font-medium text-foreground">{{ email() }}</span>): te hemos enviado el enlace para acceder a la plataforma.
          </p>
        }
        @default {
          <h1 class="mt-6 text-2xl font-semibold tracking-tight">Tu alta está en revisión</h1>
          <p class="mt-2 text-[15px] leading-relaxed text-muted-foreground">
            Ya tenemos tus datos, tu documentación y tu contrato firmado. Revisaremos tu documentación y te avisaremos
            por email cuando tu alta esté aprobada; en ese email recibirás tu acceso a la plataforma.
          </p>
        }
      }

      @if (!approved && store.needsSignature()) {
        <div class="su-card mt-8 p-5 text-left">
          <h2 class="text-sm font-semibold">Te falta firmar el contrato</h2>
          <p class="mt-1 text-sm text-muted-foreground">Mientras revisamos tu documentación, puedes revisar y firmar tu contrato de colaboración.</p>
          <button type="button" class="su-btn su-btn-primary mt-4 w-full sm:w-auto" (click)="store.continueToSign()">
            Continuar con la firma
            <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
          </button>
        </div>
      }

      <div class="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
        @if (approved) {
          <a routerLink="/" class="su-btn su-btn-primary">Ir a iniciar sesión</a>
        } @else if (canDownload()) {
          <button type="button" class="su-btn su-btn-secondary" [disabled]="downloading()" (click)="downloadSigned()">
            @if (downloading()) { <span class="su-spinner"></span> }
            @else { <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/></svg> }
            Descargar contrato firmado
          </button>
        }
        <a href="mailto:apolo@apoloenergies.es" class="su-btn su-btn-secondary">Escribir a Apolo</a>
      </div>
      @if (downloadError(); as e) { <p class="su-error mt-3" role="alert">{{ e }}</p> }
    </div>
  `,
})
export class SignupReviewStatus {
  protected readonly store = inject(SignupStore);
  private readonly api = inject(SIGNUP_API);

  protected readonly email = computed(() => this.store.invitation()?.email || this.store.data().email || 'tu email');
  protected readonly canDownload = computed(() => !!this.api.download && !!this.store.session() && !!this.store.result());
  protected readonly downloading = signal(false);
  protected readonly downloadError = signal<string | null>(null);

  protected async downloadSigned(): Promise<void> {
    const session = this.store.session();
    if (!this.api.download || !session || this.downloading()) return;
    this.downloading.set(true);
    this.downloadError.set(null);
    try {
      await this.api.download(session, 'signed', this.store.result()?.reference || null);
    } catch (e) {
      this.downloadError.set(signupErrorMessage(e, 'No hemos podido descargar el contrato. Inténtalo de nuevo en unos minutos.'));
    } finally {
      this.downloading.set(false);
    }
  }
}
