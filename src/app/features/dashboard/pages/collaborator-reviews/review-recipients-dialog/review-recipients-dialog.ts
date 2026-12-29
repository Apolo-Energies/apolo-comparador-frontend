import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { DialogComponent } from '@apolo-energies/ui';
import { CollaboratorReviewsService } from '../../../../../core/services/collaborator-reviews.service';
import { ReviewRecipients } from '../../../../../core/models/collaborator-review.model';

/**
 * Quién recibe el email "Nueva alta pendiente de revisión" cuando un colaborador firma
 * (y el de "Documentos corregidos"). Si la lista queda vacía se usa la lista general del entorno.
 */
@Component({
  selector: 'app-review-recipients-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent],
  styleUrls: ['../noche-legado.css', '../noche-legado-pg.css'],
  template: `
    <ui-dialog class="pg-in" [open]="open()" [closeable]="!busy()" maxWidth="max-w-lg" (openChange)="$event ? null : closed.emit()">
      <div class="border-b border-border px-6 pb-4 pt-5">
        <h3 class="pr-8 text-lg font-semibold text-foreground">Avisos de nuevas altas</h3>
        <p class="mt-0.5 text-sm text-muted-foreground">
          Cuando un colaborador firma su contrato, estas personas reciben un email para revisar su documentación y aprobar el alta.
        </p>
      </div>

      <div class="flex flex-col gap-4 px-6 py-5">
        <form class="flex gap-2" (submit)="$event.preventDefault(); add()" novalidate>
          <label for="recipient-email" class="sr-only">Email del destinatario</label>
          <input id="recipient-email" type="email" autocomplete="off" placeholder="nombre@apoloenergies.es" maxlength="254"
                 [value]="email()" (input)="email.set(value($event)); error.set(null)" [disabled]="busy() || !data()"
                 class="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40" />
          <button type="submit" [disabled]="busy() || !email().trim() || !data()"
                  class="inline-flex h-9 shrink-0 items-center rounded-lg bg-primary-button px-3.5 text-sm font-semibold text-primary-button-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
            Añadir
          </button>
        </form>
        @if (error(); as e) { <p class="-mt-2 text-xs text-danger" role="alert">{{ e }}</p> }

        @if (loadError()) {
          <div class="flex items-center justify-between rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
            No se pudo cargar la lista.
            <button type="button" class="font-medium hover:underline" (click)="load()">Reintentar</button>
          </div>
        } @else if (!data()) {
          <p class="text-sm text-muted-foreground">Cargando…</p>
        } @else {
          @let d = data()!;
          @if (d.recipients.length) {
            <ul class="divide-y divide-border/60 rounded-lg border border-border">
              @for (r of d.recipients; track r.id) {
                <li class="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span class="truncate text-foreground">{{ r.email }}</span>
                  <button type="button" (click)="remove(r.id, r.email)" [disabled]="busy()" [attr.aria-label]="'Quitar ' + r.email"
                          class="shrink-0 text-xs font-medium text-danger hover:underline disabled:opacity-50">
                    Quitar
                  </button>
                </li>
              }
            </ul>
          } @else {
            <div class="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
              No hay nadie en la lista. Mientras tanto los avisos van a la lista general del sistema:
              @if (d.fallback.length) {
                <span class="font-medium">{{ d.fallback.join(', ') }}</span>.
              } @else {
                <span class="font-medium">que también está vacía, así que no llegarán a nadie</span>.
              }
            </div>
          }
        }
      </div>

      <div class="flex justify-end border-t border-border px-6 py-4">
        <button type="button" (click)="closed.emit()" [disabled]="busy()"
                class="h-9 rounded-lg border border-border px-3.5 text-sm font-medium text-foreground hover:bg-accent/30 disabled:opacity-50">
          Cerrar
        </button>
      </div>
    </ui-dialog>
  `,
})
export class ReviewRecipientsDialog {
  private readonly api = inject(CollaboratorReviewsService);

  readonly open = input(false);
  readonly closed = output<void>();

  protected readonly data = signal<ReviewRecipients | null>(null);
  protected readonly loadError = signal(false);
  protected readonly email = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  constructor() {
    // Se recarga cada vez que se abre: otro Master puede haberla cambiado.
    effect(() => { if (this.open()) this.load(); });
  }

  protected load(): void {
    this.loadError.set(false);
    this.api.recipients().subscribe({
      next: d => this.data.set(d),
      error: () => this.loadError.set(true),
    });
  }

  protected add(): void {
    const email = this.email().trim();
    if (!email || this.busy()) return;
    this.busy.set(true);
    this.api.addRecipient(email).subscribe({
      next: d => { this.data.set(d); this.email.set(''); this.busy.set(false); },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        this.error.set(err.status === 400 || err.status === 409
          ? (err.error?.error ?? 'No se pudo añadir ese email.')
          : 'No se pudo añadir el destinatario. Inténtalo de nuevo.');
      },
    });
  }

  protected remove(id: string, email: string): void {
    if (this.busy() || !confirm(`¿Quitar ${email} de los avisos de nuevas altas?`)) return;
    this.busy.set(true);
    this.api.removeRecipient(id).subscribe({
      next: d => { this.data.set(d); this.busy.set(false); },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        if (err.status === 404) this.load();
        else this.error.set('No se pudo quitar el destinatario. Inténtalo de nuevo.');
      },
    });
  }

  protected value(ev: Event): string {
    return (ev.target as HTMLInputElement).value;
  }
}
