import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { DocumentSlot, DocumentType, UploadedDocument, documentSlotsFor } from '../../signup.models';
import { SignupStore } from '../../signup.store';
import { SIGNUP_API } from '../../signup-api';
import { SignupApiError, signupErrorMessage } from '../../signup-errors';
import {
  DOCUMENT_ACCEPT, MAX_TOTAL_DOCUMENT_BYTES, documentFileError, formatFileSize, totalTooLargeMessage,
} from '../../document-files';

@Component({
  selector: 'app-step-documents',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  templateUrl: './step-documents.html',
})
export class StepDocuments {
  protected readonly store = inject(SignupStore);
  protected readonly api = inject(SIGNUP_API);

  protected readonly slots = computed(() => documentSlotsFor(this.store.data().personType));
  protected readonly required = computed(() => this.slots().filter(s => s.required));
  protected readonly optional = computed(() => this.slots().filter(s => !s.required));
  protected readonly missingRequired = computed(() =>
    this.required().filter(s => !this.doc(s.type)).length);

  protected readonly errors = signal<Partial<Record<DocumentType, string>>>({});
  protected readonly dragOver = signal<DocumentType | null>(null);
  protected readonly submitting = signal(false);
  protected readonly submitted = signal(false);
  protected readonly serverError = signal<string | null>(null);

  protected readonly accept = DOCUMENT_ACCEPT;

  protected doc(type: DocumentType): UploadedDocument | undefined {
    return this.store.documents().find(d => d.type === type);
  }

  protected errorFor(type: DocumentType): string | undefined {
    return this.errors()[type];
  }

  protected onPick(slot: DocumentSlot, ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.accept_(slot, file);
  }

  protected onDrop(slot: DocumentSlot, ev: DragEvent): void {
    ev.preventDefault();
    this.dragOver.set(null);
    const file = ev.dataTransfer?.files?.[0];
    if (file) this.accept_(slot, file);
  }

  protected onDragOver(slot: DocumentSlot, ev: DragEvent): void {
    ev.preventDefault();
    this.dragOver.set(slot.type);
  }

  protected remove(type: DocumentType): void {
    this.store.removeDocument(type);
  }

  protected size(bytes: number): string {
    return formatFileSize(bytes);
  }

  protected isPdf(d: UploadedDocument): boolean {
    return d.file.type === 'application/pdf' || d.file.name.toLowerCase().endsWith('.pdf');
  }

  private accept_(slot: DocumentSlot, file: File): void {
    const setErr = (msg: string | null) =>
      this.errors.update(e => ({ ...e, [slot.type]: msg ?? undefined }));

    const error = documentFileError(file);
    if (error) return setErr(error);

    setErr(null);
    const isImage = file.type === 'image/jpeg' || file.type === 'image/png';
    this.store.setDocument({ type: slot.type, file, previewUrl: isImage ? URL.createObjectURL(file) : null });
  }

  protected back(): void {
    this.store.goTo('data');
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.serverError.set(null);
    if (this.missingRequired() > 0) return;
    const total = this.store.documents().reduce((sum, d) => sum + d.file.size, 0);
    if (total > MAX_TOTAL_DOCUMENT_BYTES) {
      this.serverError.set(totalTooLargeMessage(total));
      return;
    }

    this.submitting.set(true);
    try {
      const session = await this.api.startSession(this.store.data(), this.store.documents());
      this.store.session.set(session);
      this.store.goTo(this.api.emailPreverified ? 'review' : 'verify');
    } catch (e) {
      if (e instanceof SignupApiError && e.code === 'invitationGone') { this.store.blockWith('expiredInvitation'); return; }
      this.serverError.set(signupErrorMessage(e, 'No hemos podido subir la documentación. Revisa tu conexión e inténtalo de nuevo.'));
    } finally {
      this.submitting.set(false);
    }
  }
}
