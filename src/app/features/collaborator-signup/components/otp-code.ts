import { ChangeDetectionStrategy, Component, ElementRef, input, model, output, signal, viewChild } from '@angular/core';

/**
 * Campo de código de 6 dígitos. Es un único <input> real (para que el autocompletado
 * de SMS de iOS/Android y el pegado funcionen) dibujado como 6 casillas.
 */
@Component({
  selector: 'app-otp-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative inline-flex gap-1.5 sm:gap-2" (click)="focus()">
      @for (i of slots; track i) {
        @let ch = value()[i];
        @let active = focused() && !disabled() && (i === value().length || (i === 5 && value().length === 6));
        <div class="flex h-12 w-10 items-center justify-center rounded-xl border bg-background text-xl font-semibold tabular-nums transition-[border-color,box-shadow] sm:h-14 sm:w-12 sm:text-2xl"
             [class]="invalid() ? 'border-danger text-danger'
                     : active ? 'border-primary-button shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-primary-button)_22%,transparent)]'
                     : ch ? 'border-ring' : 'border-border'"
             [class.opacity-50]="disabled()">
          @if (ch) { {{ ch }} }
          @else if (active) { <span class="h-6 w-px animate-pulse bg-primary-button"></span> }
        </div>
        @if (i === 2) { <span class="mx-0.5 self-center text-muted-foreground" aria-hidden="true">–</span> }
      }
      <input #box type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6"
             class="absolute inset-0 size-full cursor-text opacity-0"
             [value]="value()" [disabled]="disabled()" [attr.aria-label]="label()" [attr.aria-invalid]="invalid()"
             (input)="onInput($event)" (focus)="focused.set(true)" (blur)="focused.set(false)" />
    </div>
  `,
})
export class OtpCode {
  readonly value = model('');
  readonly disabled = input(false);
  readonly invalid = input(false);
  readonly label = input('Código de verificación de 6 dígitos');
  readonly completed = output<string>();

  protected readonly slots = [0, 1, 2, 3, 4, 5];
  protected readonly focused = signal(false);
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');

  focus(): void {
    const el = this.box().nativeElement;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }

  protected onInput(ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const digits = el.value.replace(/\D/g, '').slice(0, 6);
    el.value = digits;
    this.value.set(digits);
    if (digits.length === 6) this.completed.emit(digits);
  }
}
