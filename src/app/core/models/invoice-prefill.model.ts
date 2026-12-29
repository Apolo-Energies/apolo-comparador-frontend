export type InvoiceMissingField = 'holder' | 'taxId' | 'cups' | 'address' | 'tariff' | 'powers';

/** Datos propuestos por el OCR del alta rápida; el usuario siempre los revisa. */
export interface InvoicePrefill {
  isGas:              boolean;
  isCompany:          boolean;
  holderName:         string | null;
  personName:         { firstName: string; surname1: string; surname2: string } | null;
  taxId:              string | null;
  cups:               string | null;
  tariff:             string | null;
  supplyAddress:      {
    line: string; streetType: string | null; street: string; number: string | null;
    postalCode: string | null; city: string | null; province: string | null;
  } | null;
  contractedPowersKw: number[];
  missingFields:      InvoiceMissingField[];
  hasUnreadPages:     boolean;
}
