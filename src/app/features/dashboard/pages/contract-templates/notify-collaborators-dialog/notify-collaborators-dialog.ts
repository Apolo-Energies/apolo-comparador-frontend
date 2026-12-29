import {
  ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, filter, map, of, switchMap, tap } from 'rxjs';
import { AlertService, DialogComponent } from '@apolo-energies/ui';
import { ContractTemplate } from '../../../../../core/models/contract-template.model';
import { TermsNotificationPreview } from '../../../../../core/models/terms-notification.model';
import { TermsNotificationService } from '../../../../../core/services/terms-notification.service';

export function defaultNotifySubject(version: string): string {
  return `Actualización del contrato de colaboración – versión ${version}`;
}

/**
 * "Avisar a los colaboradores": email INFORMATIVO con el resumen de los cambios de una versión
 * de plantilla. No obliga a nadie a volver a firmar.
 */
@Component({
  selector: 'app-notify-collaborators-dialog',
  standalone: true,
  imports: [DialogComponent],
  templateUrl: './notify-collaborators-dialog.html',
  styleUrls: ['../../collaborator-reviews/noche-legado.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotifyCollaboratorsDialogComponent {
  readonly open     = input(false);
  readonly template = input<ContractTemplate | null>(null);
  /** true si se ha enviado el aviso. */
  readonly closed   = output<boolean>();

  private readonly api = inject(TermsNotificationService);
  private readonly alert = inject(AlertService);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly subject = signal('');
  protected readonly summary = signal('');
  protected readonly includePending = signal(false);

  protected readonly preview = signal<TermsNotificationPreview | null>(null);
  protected readonly previewHtml = signal<SafeHtml | null>(null);
  protected readonly previewLoading = signal(false);
  protected readonly previewError = signal(false);
  protected readonly sending = signal(false);

  protected readonly recipientCount = computed(() => this.preview()?.recipientCount ?? null);
  protected readonly canSend = computed(() =>
    !!this.template() && this.summary().trim().length > 0 && !this.sending() && !this.previewLoading()
    && (this.recipientCount() ?? 0) > 0);

  constructor() {
    // Al abrir (o cambiar de plantilla) se rellenan asunto y resumen con los datos de la versión.
    effect(() => {
      const open = this.open();
      const tpl = this.template();
      if (!open || !tpl) return;
      untracked(() => {
        this.subject.set(defaultNotifySubject(tpl.version));
        this.summary.set(tpl.changeNotes ?? '');
        this.includePending.set(false);
        this.preview.set(null);
        this.previewHtml.set(null);
        this.previewError.set(false);
        this.sending.set(false);
      });
    });

    // Vista previa en vivo (email renderizado por el backend + nº de destinatarios).
    toObservable(computed(() => ({
      open: this.open(), id: this.template()?.id ?? null,
      summary: this.summary(), includePending: this.includePending(), subject: this.subject(),
    }))).pipe(
      filter(s => s.open && !!s.id),
      tap(() => { this.previewLoading.set(true); this.previewError.set(false); }),
      debounceTime(450),
      switchMap(s => this.api.preview(s.id!, s.summary, s.includePending, s.subject).pipe(
        map(p => p as TermsNotificationPreview | null),
        catchError(() => of(null)),
      )),
      takeUntilDestroyed(),
    ).subscribe(p => {
      this.previewLoading.set(false);
      if (!p) { this.previewError.set(true); return; }
      this.preview.set(p);
      // El iframe va con sandbox="" (sin scripts ni mismo origen): se muestra tal cual lo enviará el backend.
      this.previewHtml.set(this.sanitizer.bypassSecurityTrustHtml(p.html));
    });
  }

  protected onSubject(ev: Event): void { this.subject.set((ev.target as HTMLInputElement).value); }
  protected onSummary(ev: Event): void { this.summary.set((ev.target as HTMLTextAreaElement).value); }
  protected onIncludePending(ev: Event): void { this.includePending.set((ev.target as HTMLInputElement).checked); }

  protected cancel(): void {
    if (this.sending()) return;
    this.closed.emit(false);
  }

  protected send(): void {
    const tpl = this.template();
    if (!tpl || !this.canSend()) return;
    this.sending.set(true);
    const subject = this.subject().trim();
    this.api.send(tpl.id, {
      subject: subject || undefined,
      summary: this.summary().trim(),
      includePending: this.includePending(),
    }).subscribe({
      next: res => {
        this.sending.set(false);
        const n = res?.recipientCount ?? this.recipientCount() ?? 0;
        this.alert.show(`Aviso en marcha: se enviará a ${n} ${n === 1 ? 'colaborador' : 'colaboradores'}`, 'success', 5000);
        this.closed.emit(true);
      },
      error: () => {
        this.sending.set(false);
        this.alert.show('No se pudo enviar el aviso a los colaboradores', 'error');
      },
    });
  }
}
