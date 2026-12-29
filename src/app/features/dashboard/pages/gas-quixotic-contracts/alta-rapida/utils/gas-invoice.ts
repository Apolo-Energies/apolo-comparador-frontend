import { InvoicePrefill } from '../../../../../../core/models/invoice-prefill.model';
import type { AltaRapidaGasDraft } from '../store/alta-rapida-gas.store';
import { GAS_ATR_RATES, GAS_STREET_TYPES } from './gas-options';

/** "RL.1" de la factura → "R1"; null si el alta no ofrece esa tarifa. */
export function toAtrRate(tariff: string | null): string | null {
  const digit = /^RL?\.?\s?(\d)$/i.exec(tariff?.trim() ?? '')?.[1];
  const rate = digit ? `R${digit}` : null;
  return rate && GAS_ATR_RATES.includes(rate) ? rate : null;
}

/** Campos del borrador que salen de la factura; vacío lo que no trae. */
export function invoiceToGasDraft(invoice: InvoicePrefill): Partial<AltaRapidaGasDraft> {
  const address = invoice.supplyAddress;
  const streetType = GAS_STREET_TYPES.find(t => t.toLowerCase() === address?.streetType?.toLowerCase());
  const cp = address?.postalCode ?? '';
  return {
    fullName:       invoice.holderName ?? '',
    personType:     invoice.isCompany ? 'legal_entity' : 'natural_person',
    documentNumber: invoice.taxId ?? '',
    documentType:   /^[XYZ]/i.test(invoice.taxId ?? '') ? 'NIE' : 'NIF',
    billingAddressStreetType: streetType ?? '',
    // Tipo de vía que el alta no ofrece ("Plaza"): va delante del nombre para no perderlo.
    billingAddressStreet:     streetType ? address!.street : [address?.streetType, address?.street].filter(Boolean).join(' '),
    billingAddressNumber:     address?.number ?? '',
    billingAddressPostalCode: cp,
    billingAddressCityName:   address?.city ?? '',
    billingAddressStateCode:  cp.slice(0, 2),
    cups:            invoice.cups ?? '',
    supplyPointName: address?.line ?? '',
    contractAtrRate: toAtrRate(invoice.tariff) ?? '',
  };
}
