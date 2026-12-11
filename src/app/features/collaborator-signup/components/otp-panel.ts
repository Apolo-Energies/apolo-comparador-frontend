import {
  ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, input, output, signal, viewChild,
} from '@angular/core';
import { OtpChannel, OtpPurpose } from '../signup.models';
import { OTP_PORT, OtpRetryLater } from './otp-port';
import { OtpCode } from './otp-code';

type Phase = 'idle' | 'sending' | 'sent' | 'verifying' | 'verified' | 'locked';

/**
 * Tarjeta que envía un código OTP por email y lo verifica. El envío y la comprobación
 * los hace el {@link OTP_PORT} que provea la página (alta de colaborador, firma de contrato…).
 */
@Component({
  selector: 'app-otp-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OtpCode],
  host: { class: 'block' },
  template: `
    <div class="su-card p-5 transition-colors sm:p-6"
         [style.border-color]="phase() === 'verified' ? 'color-mix(in srgb, var(--color-success) 40%, transparent)' : null">
      <div class="flex items-start gap-3">
        <span class="flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors"
              [class]="phase() === 'verified' ? 'bg-success/15 text-success' : 'bg-primary-button/10 text-primary-button'">
          @if (phase() === 'verified') {
            <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
          } @else {
            <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
          }
        </span>
        <div class="min-w-0 flex-1">
          <h3 class="font-semibold">{{ title() }}</h3>
          <p class="mt-0.5 text-sm text-muted-foreground">
            @switch (phase()) {
              @case ('verified') { {{ verifiedText() }} <span class="font-medium text-foreground">{{ target() }}</span> }
              @case ('idle')     { {{ description() }} <span class="font-medium text-foreground">{{ target() }}</span> }
              @case ('sending')  { Enviando código a <span class="font-medium text-foreground">{{ target() }}</span>… }
              @default           { Introduce el código que hemos enviado a <span class="font-medium text-foreground">{{ masked() || target() }}</span>. }
            }
          </p>
        </div>
      </div>

      @switch (phase()) {
        @case ('idle') {
          <button type="button" class="su-btn su-btn-secondary mt-5 w-full sm:w-auto" (click)="send()">
            Enviar código por email
          </button>
        }
        @case ('sending') {
          <div class="mt-5 flex items-center gap-2 text-sm text-muted-foreground"><span class="su-spinner"></span> Enviando…</div>
        }
        @case ('verified') {}
        @default {
          <div class="su-fade-in mt-5">
            <div class="flex flex-wrap items-center gap-4">
              <app-otp-code [(value)]="code" [disabled]="phase() === 'verifying' || phase() === 'locked'"
                            [invalid]="!!error()" (completed)="verify($event)" />
              @if (phase() === 'verifying') {
                <span class="flex items-center gap-2 text-sm text-muted-foreground"><span class="su-spinner"></span> Comprobando…</span>
              }
            </div>

            @if (error(); as e) { <p class="su-error mt-2" role="alert">{{ e }}</p> }
            @else if (notice(); as n) { <p class="mt-2 text-xs text-muted-foreground" role="status">{{ n }}</p> }

            <div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              @if (resendIn() > 0) {
                <span class="tabular-nums text-muted-foreground">Reenviar en {{ resendLabel() }}</span>
              } @else {
                <button type="button" class="font-medium text-primary-button hover:underline" (click)="send()">Reenviar código</button>
              }
              @if (demoCode(); as dc) {
                <span class="rounded-md bg-warning/10 px-2 py-0.5 text-xs text-warning ring-1 ring-warning/25">
                  Demo: el código es <b class="tabular-nums">{{ dc }}</b>
                </span>
              }
            </div>
          </div>
        }
      }
    </div>
  `,
})
export class OtpPanel {
  private readonly port = inject(OTP_PORT);

  readonly channel = input.required<OtpChannel>();
  readonly purpose = input<OtpPurpose>('verify');
  readonly target = input.required<string>();
  readonly title = input.required<string>();
  readonly description = input('Te enviaremos un código de 6 dígitos a');
  readonly verifiedText = input('Verificado:');
  readonly alreadyVerified = input(false);
  readonly autoSend = input(false);
  readonly verified = output<string>();

  protected readonly phase = signal<Phase>('idle');
  protected readonly code = signal('');
  protected readonly masked = signal('');
  protected readonly demoCode = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly resendIn = signal(0);
  protected readonly resendLabel = computed(() => {
    const s = this.resendIn();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  private readonly otp = viewChild(OtpCode);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopTimer());
    afterNextRender(() => {
      if (this.alreadyVerified()) this.phase.set('verified');
      else if (this.autoSend()) this.send();
    });
  }

  async send(): Promise<void> {
    this.phase.set('sending');
    this.error.set(null);
    this.notice.set(null);
    this.code.set('');
    try {
      const r = await this.port.send(this.channel(), this.purpose());
      this.masked.set(r.maskedTarget);
      this.demoCode.set(r.demoCode ?? null);
      this.phase.set('sent');
      this.startTimer(r.resendInSec);
      setTimeout(() => this.otp()?.focus());
    } catch (e) {
      if (e instanceof OtpRetryLater) {
        // Ya se envió un código hace un momento: sigue valiendo, solo hay que esperar para pedir otro.
        this.phase.set('sent');
        this.notice.set('Ya te enviamos un código hace un momento. Revisa tu bandeja de entrada (y la de spam).');
        this.startTimer(e.retryAfterSec);
        setTimeout(() => this.otp()?.focus());
        return;
      }
      this.phase.set('idle');
      this.error.set('No hemos podido enviar el código. Inténtalo de nuevo.');
    }
  }

  protected async verify(code: string): Promise<void> {
    if (this.phase() !== 'sent') return;
    this.phase.set('verifying');
    this.error.set(null);
    this.notice.set(null);
    try {
      const r = await this.port.verify(this.channel(), this.purpose(), code);
      if (r.ok) {
        this.phase.set('verified');
        this.stopTimer();
        this.verified.emit(code);
        return;
      }
      this.code.set('');
      if (r.attemptsLeft <= 0) {
        this.phase.set('locked');
        this.resendIn.set(0);
        this.error.set('Has agotado los intentos. Pide un código nuevo.');
      } else {
        this.phase.set('sent');
        this.error.set(`Código incorrecto. Te quedan ${r.attemptsLeft} intento${r.attemptsLeft === 1 ? '' : 's'}.`);
        setTimeout(() => this.otp()?.focus());
      }
    } catch {
      this.phase.set('sent');
      this.error.set('No hemos podido comprobar el código. Inténtalo de nuevo.');
    }
  }

  private startTimer(sec: number): void {
    this.stopTimer();
    this.resendIn.set(sec);
    this.timer = setInterval(() => {
      const next = this.resendIn() - 1;
      this.resendIn.set(Math.max(0, next));
      if (next <= 0) this.stopTimer();
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
