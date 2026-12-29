import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { DialogComponent } from '@apolo-energies/ui';

/**
 * Diálogo con un texto (motivo del rechazo, mensaje para el colaborador…) y confirmación.
 * La acción la hace el padre al recibir `confirmed`; mientras, `busy` bloquea el diálogo.
 */
@Component({
  selector: 'app-review-prompt-dialog',
  standalone: true,
  imports: [DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../noche-legado.css', '../noche-legado-pg.css'],
  template: `
    <ui-dialog class="pg-in" [open]="open()" [closeable]="!busy()" maxWidth="max-w-lg" (openChange)="$event ? null : cancel()">
      <form (submit)="$event.preventDefault(); confirm()" novalidate>
        <div class="border-b border-border px-6 pb-4 pt-5">
          <h3 class="pr-8 text-lg font-semibold text-foreground">{{ title() }}</h3>
          @if (description()) { <p class="mt-0.5 text-sm text-muted-foreground">{{ description() }}</p> }
        </div>

        <div class="flex flex-col gap-2 px-6 py-5">
          <ng-content />
          <label [for]="fieldId" class="block text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {{ label() }}
            @if (!required()) { <span class="normal-case tracking-normal opacity-70">(opcional)</span> }
          </label>
          <textarea [id]="fieldId" rows="4" [value]="text()" (input)="text.set(value($event))" [disabled]="busy()"
                    [attr.maxlength]="max()" [placeholder]="placeholder()" [attr.aria-invalid]="!!fieldError()"
                    class="w-full resize-y rounded-md border border-border bg-input px-3 py-2 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
                    [class.border-danger]="!!fieldError()"></textarea>
          <div class="flex items-start justify-between gap-3">
            <p class="text-xs text-danger">{{ fieldError() }}</p>
            <p class="shrink-0 text-[11px] tabular-nums text-muted-foreground">{{ text().length }} / {{ max() }}</p>
          </div>
          @if (error(); as e) {
            <div class="rounded-lg border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-sm text-danger" role="alert">{{ e }}</div>
          }
        </div>

        <div class="flex items-center justify-end gap-2 border-t border-border px-6 py-4">
          <button type="button" (click)="cancel()" [disabled]="busy()"
                  class="h-9 rounded-lg border border-border px-4 text-sm font-medium text-foreground hover:bg-accent/30 disabled:opacity-50">Cancelar</button>
          <button type="submit" [disabled]="busy()"
                  class="inline-flex h-9 items-center gap-2 rounded-lg px-4 text-sm font-semibold hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  [class]="danger() ? 'bg-danger text-white' : 'bg-primary-button text-primary-button-foreground'">
            @if (busy()) {
              <svg class="size-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" stroke-opacity="0.3"/><path d="M4 12a8 8 0 018-8" stroke="currentColor" stroke-width="3"/></svg>
            }
            {{ confirmLabel() }}
          </button>
        </div>
      </form>
    </ui-dialog>
  `,
})
export class ReviewPromptDialog {
  private static nextId = 0;

  readonly open = input(false);
  readonly title = input.required<string>();
  readonly description = input<string | null>(null);
  readonly label = input('Texto');
  readonly placeholder = input('');
  readonly confirmLabel = input('Confirmar');
  readonly required = input(false);
  readonly min = input(0);
  readonly max = input(500);
  readonly danger = input(false);
  /** Texto inicial al abrir (p. ej. el motivo actual al cambiarlo). */
  readonly initial = input('');
  readonly busy = input(false);
  /** Error de la acción (lo pone el padre). */
  readonly error = input<string | null>(null);

  readonly confirmed = output<string>();
  readonly cancelled = output<void>();

  protected readonly fieldId = `review-prompt-${ReviewPromptDialog.nextId++}`;
  protected readonly text = signal('');
  protected readonly touched = signal(false);
  protected readonly fieldError = computed(() => {
    if (!this.touched()) return '';
    const len = this.text().trim().length;
    if (this.required() && len === 0) return 'Este campo es obligatorio.';
    if (len > 0 && len < this.min()) return `Escribe al menos ${this.min()} caracteres.`;
    return '';
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const initial = this.initial();
      untracked(() => { this.text.set(initial); this.touched.set(false); });
    });
  }

  protected value(ev: Event): string {
    return (ev.target as HTMLTextAreaElement).value;
  }

  protected cancel(): void {
    if (!this.busy()) this.cancelled.emit();
  }

  protected confirm(): void {
    this.touched.set(true);
    if (this.busy() || this.fieldError()) return;
    this.confirmed.emit(this.text().trim());
  }
}
