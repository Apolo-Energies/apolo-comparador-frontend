import { Injectable, signal } from '@angular/core';
import { InvoicePrefill } from '../../../../../../core/models/invoice-prefill.model';
import { invoiceToGasDraft } from '../utils/gas-invoice';
import { AltaRapidaGasResponse, AltaRapidaPersonType } from '../../../../../../core/models/alta-rapida-gas.model';

/** Borrador del wizard: todo en string para que los inputs mapeen 1:1; se tipa/convierte al enviar. */
export interface AltaRapidaGasDraft {
  fullName:       string;
  personType:     AltaRapidaPersonType;
  documentNumber: string;
  documentType:   string;
  email:          string;
  phoneNumber:    string;
  cnae:           string;

  billingAddressStreetType:  string;
  billingAddressStreet:      string;
  billingAddressNumber:      string;
  billingAddressPostalCode:  string;
  billingAddressCityName:    string;
  billingAddressStateCode:   string;

  bankAccountNumber: string;

  cups:            string;
  supplyPointName: string;
  contractCode:    string;

  productId:               string;
  contractAtrRate:         string;
  contractQa:              string;
  contractQd:              string;
  activationType:          string;
  /** JSON crudo opcional; debe parsear a un array [{code, name, value}]. Se valida en producto-activacion. */
  contractParamsJson: string;
}

export const EMPTY_ALTA_RAPIDA_GAS_DRAFT: AltaRapidaGasDraft = {
  fullName:       '',
  personType:     'natural_person',
  documentNumber: '',
  documentType:   'NIF',
  email:          '',
  phoneNumber:    '',
  cnae:           '',

  billingAddressStreetType:  'Calle',
  billingAddressStreet:      '',
  billingAddressNumber:      '',
  billingAddressPostalCode:  '',
  billingAddressCityName:    '',
  billingAddressStateCode:   '',

  bankAccountNumber: '',

  cups:            '',
  supplyPointName: '',
  contractCode:    '',

  productId:              '',
  contractAtrRate:        'R1',
  contractQa:             '',
  contractQd:             '',
  activationType:         'A',
  contractParamsJson:     '',
};

@Injectable({ providedIn: 'root' })
export class AltaRapidaGasStore {
  readonly draft  = signal<AltaRapidaGasDraft>({ ...EMPTY_ALTA_RAPIDA_GAS_DRAFT });
  readonly result = signal<AltaRapidaGasResponse | null>(null);

  readonly invoicePrefill  = signal<InvoicePrefill | null>(null);
  readonly invoiceFileName = signal('');
  /** El CUPS de la factura se consulta en el SIPS una sola vez, al llegar al paso 3. */
  cupsPendingValidation = false;

  /** La primera factura respeta lo escrito; al cambiarla se vacía lo que la nueva no trae. */
  setInvoice(invoice: InvoicePrefill, fileName: string): void {
    const replacing = !!this.invoicePrefill();
    const patch = Object.fromEntries(
      Object.entries(invoiceToGasDraft(invoice)).filter(([, value]) => replacing || value !== ''),
    ) as Partial<AltaRapidaGasDraft>;
    this.update({ ...patch, ...(replacing ? { cnae: '', contractQa: '', contractQd: '', contractCode: '' } : {}) });
    if (!this.draft().contractAtrRate) this.update({ contractAtrRate: EMPTY_ALTA_RAPIDA_GAS_DRAFT.contractAtrRate });
    this.invoicePrefill.set(invoice);
    this.invoiceFileName.set(fileName);
    this.cupsPendingValidation = !!invoice.cups;
  }

  update(patch: Partial<AltaRapidaGasDraft>): void {
    this.draft.update(d => ({ ...d, ...patch }));
  }

  setResult(result: AltaRapidaGasResponse | null): void {
    this.result.set(result);
  }

  reset(): void {
    this.draft.set({ ...EMPTY_ALTA_RAPIDA_GAS_DRAFT });
    this.result.set(null);
    this.invoicePrefill.set(null);
    this.invoiceFileName.set('');
    this.cupsPendingValidation = false;
  }
}
