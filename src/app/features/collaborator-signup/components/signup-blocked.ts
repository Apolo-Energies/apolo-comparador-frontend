import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { SignupStore } from '../signup.store';
import { SignupBlock } from '../signup.models';

type Tone = 'danger' | 'warning' | 'muted' | 'success';

const GONE_TEXT = 'Esta invitación ha caducado o ya no es válida. Pide a Apolo Energies que te envíe una nueva y vuelve a empezar desde el enlace del email.';

const COPY: Record<SignupBlock, { title: string; text: string; tone: Tone; icon: 'mail' | 'clock' | 'link' | 'check' | 'ban' }> = {
  noInvitation: {
    title: 'Necesitas una invitación',
    text: 'Necesitas una invitación para darte de alta. Pide a Apolo Energies que te envíe una: te llegará por email con el enlace para empezar.',
    tone: 'muted', icon: 'mail',
  },
  invalidInvitation: { title: 'Esta invitación ya no es válida', text: GONE_TEXT, tone: 'danger', icon: 'link' },
  expiredInvitation: { title: 'Tu invitación ha caducado', text: GONE_TEXT, tone: 'warning', icon: 'clock' },
  contractExpired: {
    title: 'Tu contrato ha caducado',
    text: 'El plazo para firmarlo ha terminado. Escríbenos y te enviaremos un contrato nuevo para firmar.',
    tone: 'warning', icon: 'clock',
  },
  contractCancelled: {
    title: 'Tu contrato se ha cancelado',
    text: 'Ya no es necesario que lo firmes. Si tienes dudas, escríbenos.',
    tone: 'muted', icon: 'ban',
  },
  completed: {
    title: 'Ya has completado tu alta',
    text: 'Esta invitación ya se ha usado. Si te falta firmar el contrato, abre el último email que te hemos enviado o escríbenos.',
    tone: 'success', icon: 'check',
  },
  error: {
    title: 'No hemos podido abrir tu invitación',
    text: 'Ha habido un problema de conexión o en nuestros servidores. Inténtalo de nuevo en unos minutos.',
    tone: 'danger', icon: 'link',
  },
};

const TONES: Record<Tone, string> = {
  danger:  'bg-danger/15 text-danger ring-danger/[0.06]',
  warning: 'bg-warning/15 text-warning ring-warning/[0.06]',
  success: 'bg-success/15 text-success ring-success/[0.06]',
  muted:   'bg-muted text-muted-foreground ring-muted/40',
};

/** Pantallas del asistente cuando no se puede continuar (sin invitación, caducada, contrato cancelado…). */
@Component({
  selector: 'app-signup-blocked',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let c = copy();
    <div class="su-fade-in mx-auto max-w-lg pt-4 text-center sm:pt-10">
      <div class="mx-auto flex size-16 items-center justify-center rounded-full ring-8" [class]="tone()">
        @switch (c.icon) {
          @case ('mail')  { <svg class="size-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg> }
          @case ('clock') { <svg class="size-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg> }
          @case ('check') { <svg class="size-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg> }
          @case ('ban')   { <svg class="size-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m5.7 5.7 12.6 12.6"/></svg> }
          @default        { <svg class="size-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 15 15 9"/><path d="M11 6.5 12.5 5a4.95 4.95 0 0 1 7 7L18 13.5"/><path d="M13 17.5 11.5 19a4.95 4.95 0 0 1-7-7L6 10.5"/></svg> }
        }
      </div>
      <h1 class="mt-6 text-2xl font-semibold tracking-tight">{{ c.title }}</h1>
      <p class="mt-2 text-[15px] leading-relaxed text-muted-foreground">{{ c.text }}</p>

      <div class="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
        @if (store.block() === 'error') {
          <button type="button" class="su-btn su-btn-primary" (click)="store.retry()">Reintentar</button>
        }
        <a href="mailto:apolo@apoloenergies.es" class="su-btn su-btn-secondary">Escribir a Apolo</a>
      </div>
    </div>
  `,
})
export class SignupBlocked {
  protected readonly store = inject(SignupStore);
  protected readonly copy = computed(() => COPY[this.store.block() ?? 'error']);
  protected readonly tone = computed(() => TONES[this.copy().tone]);
}
