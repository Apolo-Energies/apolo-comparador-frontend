import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '@apolo-energies/auth';
import { AltaRapidaGasStore } from '../../store/alta-rapida-gas.store';
import { InvoicePrefill } from '../../../../../../../core/models/invoice-prefill.model';
import { InvoiceUploadComponent } from '../../../../fast-discharge/components/invoice-upload/invoice-upload';
import { toAtrRate } from '../../utils/gas-invoice';
import { getUserRoles } from '../../../../../../../core/helpers/auth.utils';
import { PHONE_COUNTRIES, splitPhone } from '../../../../fast-discharge/pages/data/data.helpers';

@Component({
  selector: 'app-arg-cliente-page',
  imports: [InvoiceUploadComponent],
  templateUrl: './cliente-page.html',
  styleUrl: '../../../../fast-discharge/alta-campos.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientePage {
  private readonly router = inject(Router);
  private readonly store  = inject(AltaRapidaGasStore);
  private readonly auth   = inject(AuthService);

  /** Master llega desde el listado y vuelve ahí; el resto de roles llega desde
   *  "Alta Rápida" del header y no tiene acceso al listado (Master-only). */
  readonly isMaster = computed(() => getUserRoles(this.auth.currentUser()).includes('Master'));

  readonly draft = this.store.draft;
  readonly phoneCountries = PHONE_COUNTRIES;

  private readonly initialPhone = splitPhone(this.store.draft().phoneNumber);
  readonly phoneCountryCode = signal(this.initialPhone.code);
  readonly phoneLocalNumber = signal(this.initialPhone.local);
  readonly phoneMaxLength   = computed(() => this.phoneCountryCode() === '+34' ? 9 : 15);

  readonly personTypeOptions = [
    { value: 'natural_person', label: 'Persona física' },
    { value: 'legal_entity',   label: 'Persona jurídica' },
  ];

  readonly documentTypeOptions = ['NIF', 'NIE', 'Pasaporte', 'VAT', 'Otros'];

  private static readonly DOCUMENT_PLACEHOLDERS: Record<string, string> = {
    NIF:       '12345678A',
    NIE:       'X1234567L',
    Pasaporte: 'AB123456',
    VAT:       'ESB12345678',
    Otros:     '',
  };

  readonly documentPlaceholder = computed(() =>
    ClientePage.DOCUMENT_PLACEHOLDERS[this.draft().documentType] ?? '12345678A'
  );

  readonly isLegalPerson = computed(() => this.draft().personType === 'legal_entity');

  readonly submitted = signal(false);

  readonly invoice         = this.store.invoicePrefill;
  readonly invoiceFileName = this.store.invoiceFileName;
  readonly invoiceNote     = computed(() => {
    const tariff = this.invoice()?.tariff;
    return tariff && !toAtrRate(tariff) ? `La factura indica la tarifa ${tariff}, que no está en la lista: compruébala en el paso 4.` : '';
  });

  onInvoice({ invoice, file }: { invoice: InvoicePrefill; file: File }): void {
    this.store.setInvoice(invoice, file.name);
  }

  readonly errors = computed<Record<string, string | null>>(() => {
    if (!this.submitted()) return { fullName: null, documentNumber: null, email: null, phone: null };
    const email = this.draft().email.trim();
    const phone = this.phoneLocalNumber().trim();
    return {
      fullName:       this.draft().fullName.trim()       === '' ? 'Obligatorio' : null,
      documentNumber: this.draft().documentNumber.trim() === '' ? 'Obligatorio' : null,
      email:          email === ''                                            ? 'Obligatorio'
                    : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)               ? 'Email inválido' : null,
      phone:          phone === ''                              ? 'Obligatorio'
                    : !/^[0-9]{9,15}$/.test(phone)               ? 'Solo dígitos, 9–15 números' : null,
    };
  });

  updateField<K extends keyof ReturnType<typeof this.store.draft>>(key: K, value: string): void {
    this.store.update({ [key]: value } as never);
  }

  onPersonTypeChange(value: string): void {
    this.store.update({
      personType: value as 'natural_person' | 'legal_entity',
      cnae: value === 'legal_entity' ? this.draft().cnae : '',
    });
  }

  onPhoneCountryChange(code: string): void {
    this.phoneCountryCode.set(code);
    this.syncPhone();
  }

  onPhoneInput(event: Event): void {
    const el = event.target as HTMLInputElement;
    const digits = el.value.replace(/\D/g, '').slice(0, this.phoneMaxLength());
    el.value = digits;
    this.phoneLocalNumber.set(digits);
    this.syncPhone();
  }

  private syncPhone(): void {
    const local = this.phoneLocalNumber().trim();
    this.store.update({ phoneNumber: local ? this.phoneCountryCode() + local : '' });
  }

  private isValid(): boolean {
    return Object.values(this.errors()).every(e => !e);
  }

  next(): void {
    this.submitted.set(true);
    if (!this.isValid()) return;
    this.router.navigate(['/dashboard/gas/quixotic-contracts/new/direccion-pago']);
  }

  cancel(): void {
    this.store.reset();
    this.router.navigate([this.isMaster() ? '/dashboard/gas/quixotic-contracts' : '/dashboard/comparator/gas']);
  }
}
