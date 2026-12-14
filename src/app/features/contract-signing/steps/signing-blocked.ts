import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ContractSigningStore, SigningBlock } from '../contract-signing.store';

const COPY: Record<SigningBlock, { title: string; text: string; tone: 'danger' | 'warning' | 'muted' }> = {
  invalid: {
    title: 'Este enlace no es válido',
    text: 'Puede que esté incompleto o que se haya sustituido por uno más reciente. Abre el último email que te hemos enviado o pídenos un enlace nuevo.',
    tone: 'danger',
  },
  notFound: {
    title: 'No encontramos este contrato',
    text: 'El contrato al que apunta el enlace ya no existe. Si crees que es un error, escríbenos y te enviaremos un enlace nuevo.',
    tone: 'muted',
  },
  expired: {
    title: 'Este contrato ha caducado',
    text: 'El plazo para firmarlo ha terminado. Escríbenos y te enviaremos un contrato nuevo para firmar.',
    tone: 'warning',
  },
  cancelled: {
    title: 'Este contrato se ha cancelado',
    text: 'Ya no es necesario que lo firmes. Si tienes dudas, escríbenos.',
    tone: 'muted',
  },
  error: {
    title: 'No hemos podido abrir el contrato',
    text: 'Ha habido un problema de conexión o en nuestros servidores. Inténtalo de nuevo en unos minutos.',
    tone: 'danger',
  },
};

@Component({
  selector: 'app-signing-blocked',
  changeDetection: ChangeDetectionStrategy.OnPush,

  template: `
    @let c = copy();
    <div class="su-fade-in mx-auto max-w-lg pt-4 text-center sm:pt-10">
      <div class="mx-auto flex size-16 items-center justify-center rounded-full ring-8"
           [class]="c.tone === 'danger' ? 'bg-danger/15 text-danger ring-danger/[0.06]'
                   : c.tone === 'warning' ? 'bg-warning/15 text-warning ring-warning/[0.06]'
                   : 'bg-muted text-muted-foreground ring-muted/40'">
        @switch (store.block()) {
          @case ('expired') {
            <svg class="size-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
          }
          @case ('cancelled') {
            <svg class="size-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m5.7 5.7 12.6 12.6"/></svg>
          }
          @case ('notFound') {
            <svg class="size-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="m10 13 4 4m0-4-4 4"/></svg>
          }
          @default {
            <svg class="size-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 15 15 9"/><path d="M11 6.5 12.5 5a4.95 4.95 0 0 1 7 7L18 13.5"/><path d="M13 17.5 11.5 19a4.95 4.95 0 0 1-7-7L6 10.5"/></svg>
          }
        }
      </div>
      <h1 class="mt-6 text-2xl font-semibold tracking-tight">{{ c.title }}</h1>
      <p class="mt-2 text-[15px] leading-relaxed text-muted-foreground">{{ c.text }}</p>

      @if (store.info(); as i) {
        @if (store.block() === 'expired' || store.block() === 'cancelled') {
          <p class="mt-4 text-sm text-muted-foreground">
            Contrato de {{ i.personType === 'Company' && i.companyName ? i.companyName : i.signerName }}
            @if (i.templateVersion) { · versión {{ i.templateVersion }} }
          </p>
        }
      }

      <div class="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
        @if (store.block() === 'error') {
          <button type="button" class="su-btn su-btn-primary" (click)="store.loadInfo()">Reintentar</button>
        }
        <a href="mailto:apolo@apoloenergies.es" class="su-btn su-btn-secondary">Escribir a Apolo</a>
      </div>
    </div>
  `,
})
export class SigningBlocked {
  protected readonly store = inject(ContractSigningStore);
  protected readonly copy = computed(() => COPY[this.store.block() ?? 'error']);
}
