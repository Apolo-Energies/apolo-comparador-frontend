import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { SIGNUP_CONSENTS, signerDisplayName } from '../../signup.models';
import { SignupStore } from '../../signup.store';
import { SIGNUP_API } from '../../signup-api';
import { SignupApiError, signupErrorMessage } from '../../signup-errors';
import { PdfPages } from '../../components/pdf-pages';
import { formatPhone } from '../../signup.validators';

@Component({
  selector: 'app-step-review',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PdfPages, DatePipe],
  templateUrl: './step-review.html',
})
export class StepReview {
  protected readonly store = inject(SignupStore);
  protected readonly api = inject(SIGNUP_API);

  protected readonly consents = SIGNUP_CONSENTS;
  protected readonly generating = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly readToEnd = signal(false);
  protected readonly pageCount = signal(0);
  protected readonly confirmEdit = signal(false);
  protected readonly copied = signal(false);

  protected readonly contract = this.store.contract;
  protected readonly phone = computed(() => formatPhone(this.store.data().phone));
  protected readonly signer = computed(() => signerDisplayName(this.store.data()));
  protected readonly hashGroups = computed(() => this.contract()?.sha256.match(/.{1,8}/g) ?? []);
  protected readonly allAccepted = computed(() =>
    this.consents.every(c => this.store.consents().includes(c.id)));
  protected readonly canContinue = computed(() => this.readToEnd() && this.allAccepted());
  protected readonly downloadUrl = computed(() => {
    const c = this.contract();
    return c ? URL.createObjectURL(c.pdf) : null;
  });

  constructor() {
    // Si vuelve desde la firma ya había leído el documento.
    if (this.store.contract() && this.store.reached().has('sign')) this.readToEnd.set(true);
    if (!this.store.contract()) void this.generate();

    inject(DestroyRef).onDestroy(() => {
      const url = this.downloadUrl();
      if (url) URL.revokeObjectURL(url);
    });
  }

  protected async generate(): Promise<void> {
    const session = this.store.session();
    if (!session) { this.store.goTo('documents'); return; }
    this.generating.set(true);
    this.error.set(null);
    try {
      this.store.contract.set(await this.api.generateContract(session));
    } catch (e) {
      if (e instanceof SignupApiError && e.code === 'invalidLink') { this.store.blockWith('invalidInvitation'); return; }
      this.error.set(signupErrorMessage(e, 'No hemos podido generar tu contrato. Inténtalo de nuevo.'));
    } finally {
      this.generating.set(false);
    }
  }

  protected toggle(id: string, ev: Event): void {
    const on = (ev.target as HTMLInputElement).checked;
    this.store.consents.update(list => on ? [...new Set([...list, id])] : list.filter(x => x !== id));
  }

  protected async copyHash(): Promise<void> {
    const h = this.contract()?.sha256;
    if (!h) return;
    try {
      await navigator.clipboard.writeText(h);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1800);
    } catch { /* sin permiso de portapapeles */ }
  }

  /** Volver a los datos invalida el contrato generado: se regenerará con los datos nuevos. */
  protected editData(): void {
    this.store.contract.set(null);
    this.store.consents.set([]);
    this.store.reached.update(s => { const n = new Set(s); n.delete('sign'); return n; });
    this.store.goTo('data');
  }
}
