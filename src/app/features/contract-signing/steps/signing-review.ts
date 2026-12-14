import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { SIGNUP_CONSENTS } from '../../collaborator-signup/signup.models';
import { PdfPages } from '../../collaborator-signup/components/pdf-pages';
import { ContractSigningStore } from '../contract-signing.store';

@Component({
  selector: 'app-signing-review',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PdfPages, DatePipe],
  templateUrl: './signing-review.html',
})
export class SigningReview {
  protected readonly store = inject(ContractSigningStore);

  protected readonly consents = SIGNUP_CONSENTS;
  protected readonly pageCount = signal(0);
  protected readonly copied = signal(false);

  protected readonly doc = this.store.document;
  protected readonly info = this.store.info;
  protected readonly hashGroups = computed(() => this.doc()?.sha256.match(/.{1,8}/g) ?? []);
  protected readonly allAccepted = computed(() => this.consents.every(c => this.store.consents().includes(c.id)));
  protected readonly canContinue = computed(() =>
    !!this.doc() && !this.store.integrityError() && this.store.readToEnd() && this.allAccepted());

  private objectUrl: string | null = null;
  protected readonly downloadUrl = signal<string | null>(null);

  constructor() {
    effect(() => {
      const d = this.doc();
      if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = d ? URL.createObjectURL(d.pdf) : null;
      this.downloadUrl.set(this.objectUrl);
    });
    inject(DestroyRef).onDestroy(() => { if (this.objectUrl) URL.revokeObjectURL(this.objectUrl); });
  }

  protected toggle(id: string, ev: Event): void {
    const on = (ev.target as HTMLInputElement).checked;
    this.store.consents.update(list => on ? [...new Set([...list, id])] : list.filter(x => x !== id));
  }

  protected async copyHash(): Promise<void> {
    const h = this.doc()?.sha256;
    if (!h) return;
    try {
      await navigator.clipboard.writeText(h);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1800);
    } catch { /* sin permiso de portapapeles */ }
  }

  protected continue(): void {
    this.store.documentChanged.set(false);
    this.store.goTo('sign');
  }
}
