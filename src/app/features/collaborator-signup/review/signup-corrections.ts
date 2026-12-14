import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { SignupStore } from '../signup.store';
import { SIGNUP_API } from '../signup-api';
import { SignupApiError, signupErrorMessage } from '../signup-errors';
import { SignupRejectedDocument } from '../signup.models';
import {
  DOCUMENT_ACCEPT, MAX_TOTAL_DOCUMENT_BYTES, documentFileError, formatFileSize, totalTooLargeMessage,
} from '../document-files';

/**
 * "Corrige tu documentación": Apolo ha rechazado algún documento al revisar el alta. Se muestran solo
 * los rechazados, con su motivo, y hay que volver a subirlos todos (POST …/documents).
 */
@Component({
  selector: 'app-signup-corrections',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './signup-corrections.html',
})
export class SignupCorrections {
  protected readonly store = inject(SignupStore);
  private readonly api = inject(SIGNUP_API);

  protected readonly accept = DOCUMENT_ACCEPT;
  protected readonly docs = computed(() => this.store.review()?.rejectedDocuments ?? []);
  protected readonly message = computed(() => this.store.review()?.message ?? null);

  protected readonly files = signal<Record<string, File>>({});
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly dragOver = signal<string | null>(null);
  protected readonly submitted = signal(false);
  protected readonly submitting = signal(false);
  protected readonly serverError = signal<string | null>(null);

  protected readonly missing = computed(() => this.docs().filter(d => !this.files()[d.type]).length);

  protected size(bytes: number): string {
    return formatFileSize(bytes);
  }

  protected fileFor(d: SignupRejectedDocument): File | undefined {
    return this.files()[d.type];
  }

  protected onPick(d: SignupRejectedDocument, ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.take(d, file);
  }

  protected onDrop(d: SignupRejectedDocument, ev: DragEvent): void {
    ev.preventDefault();
    this.dragOver.set(null);
    const file = ev.dataTransfer?.files?.[0];
    if (file) this.take(d, file);
  }

  protected onDragOver(d: SignupRejectedDocument, ev: DragEvent): void {
    ev.preventDefault();
    this.dragOver.set(d.type);
  }

  protected remove(d: SignupRejectedDocument): void {
    this.files.update(f => { const n = { ...f }; delete n[d.type]; return n; });
  }

  private take(d: SignupRejectedDocument, file: File): void {
    const error = documentFileError(file);
    this.errors.update(e => {
      const n = { ...e };
      if (error) n[d.type] = error; else delete n[d.type];
      return n;
    });
    if (!error) this.files.update(f => ({ ...f, [d.type]: file }));
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.serverError.set(null);
    if (this.missing() > 0 || this.submitting()) return;
    const uploads = this.docs().map(d => ({ type: d.type, file: this.files()[d.type] }));
    const total = uploads.reduce((sum, u) => sum + u.file.size, 0);
    if (total > MAX_TOTAL_DOCUMENT_BYTES) { this.serverError.set(totalTooLargeMessage(total)); return; }
    if (!this.api.uploadCorrections) {
      this.serverError.set('No se pueden enviar correcciones en este modo.');
      return;
    }

    this.submitting.set(true);
    try {
      const review = await this.api.uploadCorrections(uploads);
      this.store.showReview(review, 'correctionsSent');
    } catch (e) {
      if (e instanceof SignupApiError && e.code === 'invitationGone') { this.store.blockWith('invalidInvitation'); return; }
      if (e instanceof SignupApiError && e.code === 'noChangesRequested') { this.store.retry(); return; }
      this.serverError.set(signupErrorMessage(e, 'No hemos podido subir los documentos. Revisa tu conexión e inténtalo de nuevo.'));
    } finally {
      this.submitting.set(false);
    }
  }
}
