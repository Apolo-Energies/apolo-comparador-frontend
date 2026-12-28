import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { BlankContract, PersonType } from '../../signup.models';
import { SignupStore } from '../../signup.store';
import { SIGNUP_API } from '../../signup-api';
import { SignupApiError, signupErrorMessage } from '../../signup-errors';
import { PdfPages } from '../../components/pdf-pages';

/**
 * Paso inicial: el contrato de colaboración vigente en blanco (sin datos ni firmas), para leerlo
 * y descargarlo antes de rellenar nada. No obliga a leerlo hasta el final: eso se pide al revisar
 * el contrato definitivo, ya con los datos, antes de firmar.
 */
@Component({
  selector: 'app-step-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PdfPages],
  templateUrl: './step-preview.html',
})
export class StepPreview {
  protected readonly store = inject(SignupStore);
  private readonly api = inject(SIGNUP_API);

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly contract = signal<BlankContract | null>(null);
  protected readonly pageCount = signal(0);
  /** Si la invitación no fija el tipo (o en demo), aquí se elige autónomo o empresa. */
  protected readonly personType = signal<PersonType>(this.store.invitation()?.personType ?? this.store.data().personType);
  protected readonly typeLocked = this.store.typeLocked;

  private url: string | null = null;
  /** Al cambiar de tipo mientras se carga, solo cuenta la última petición. */
  private loadId = 0;
  protected readonly downloadUrl = computed(() => {
    const c = this.contract();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = c ? URL.createObjectURL(c.pdf) : null;
    return this.url;
  });

  constructor() {
    void this.load();
    inject(DestroyRef).onDestroy(() => { if (this.url) URL.revokeObjectURL(this.url); });
  }

  protected async load(): Promise<void> {
    const id = ++this.loadId;
    this.loading.set(true);
    this.error.set(null);
    this.contract.set(null);
    this.pageCount.set(0);
    try {
      const contract = await this.api.blankContract(this.personType());
      if (id === this.loadId) this.contract.set(contract);
    } catch (e) {
      if (id !== this.loadId) return;
      if (e instanceof SignupApiError && e.code === 'invitationGone') { this.store.blockWith('invalidInvitation'); return; }
      this.error.set(signupErrorMessage(e, 'No hemos podido cargar el contrato. Inténtalo de nuevo.'));
    } finally {
      if (id === this.loadId) this.loading.set(false);
    }
  }

  protected setType(type: PersonType): void {
    if (this.typeLocked() || type === this.personType()) return;
    this.personType.set(type);
    this.store.data.update(d => ({ ...d, personType: type }));
    void this.load();
  }

  protected start(): void {
    this.store.goTo('data');
  }
}
