import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { InvoicePrefill } from '../../../../../../core/models/invoice-prefill.model';
import { GasSipsService } from '../../../../../../core/services/gas-sips.service';
import { SuministroContratoPage } from '../pages/suministro-contrato/suministro-contrato-page';
import { AltaRapidaGasStore } from '../store/alta-rapida-gas.store';
import { toAtrRate } from './gas-invoice';

const invoice = (over: Partial<InvoicePrefill> = {}): InvoicePrefill => ({
  isGas: true, isCompany: true, holderName: 'Talleres Prueba S.L.', personName: null, taxId: 'A58818501',
  cups: 'ES0230000098765432HM0F', tariff: 'RL.3',
  supplyAddress: { line: 'Avenida Del Puerto 120', streetType: 'Avenida', street: 'Del Puerto', number: '120', postalCode: '03001', city: 'Alicante', province: 'Alicante' },
  contractedPowersKw: [], missingFields: [], hasUnreadPages: false, ...over,
});

describe('Alta rápida de gas desde factura', () => {
  let queries = 0;
  let store: AltaRapidaGasStore;

  beforeEach(() => {
    queries = 0;
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: GasSipsService, useValue: { getByCups: () => { queries++; return of({ ps: null }); } } }],
    });
    TestBed.overrideComponent(SuministroContratoPage, { set: { imports: [], template: '', templateUrl: undefined } });
    store = TestBed.inject(AltaRapidaGasStore);
  });

  it('rellena cliente, dirección y suministro, y nunca el IBAN', () => {
    store.setInvoice(invoice(), 'f.pdf');
    expect(store.draft()).toMatchObject({
      fullName: 'Talleres Prueba S.L.', personType: 'legal_entity', documentNumber: 'A58818501', documentType: 'NIF',
      billingAddressStreetType: 'Avenida', billingAddressStreet: 'Del Puerto', billingAddressNumber: '120',
      billingAddressPostalCode: '03001', billingAddressStateCode: '03', cups: 'ES0230000098765432HM0F',
      contractAtrRate: 'R3', bankAccountNumber: '',
    });
  });

  it('un tipo de vía que no está en la lista se conserva en el nombre', () => {
    const base = invoice().supplyAddress!;
    store.setInvoice(invoice({ supplyAddress: { ...base, streetType: 'Plaza', street: 'Mayor' } }), 'f.pdf');
    expect(store.draft().billingAddressStreet).toBe('Plaza Mayor');
  });

  it('respeta lo escrito a mano la primera vez y no mezcla clientes la segunda', () => {
    store.update({ fullName: 'Escrito a mano', email: 'cliente@example.com' });
    store.setInvoice(invoice({ holderName: null }), 'a.pdf');
    expect(store.draft().fullName).toBe('Escrito a mano');
    store.setInvoice(invoice({ holderName: null, taxId: null, supplyAddress: null }), 'b.pdf');
    expect([store.draft().fullName, store.draft().documentNumber, store.draft().billingAddressStreet]).toEqual(['', '', '']);
    expect(store.draft().email).toBe('cliente@example.com');
  });

  it('solo acepta las tarifas que ofrece el alta', () =>
    expect(['RL.1', 'R4', 'RL.2', 'TUR', null].map(toAtrRate)).toEqual(['R1', 'R4', null, null, null]));

  it('consulta el SIPS una sola vez con el CUPS de la factura', () => {
    store.setInvoice(invoice(), 'f.pdf');
    TestBed.createComponent(SuministroContratoPage);
    TestBed.createComponent(SuministroContratoPage);
    expect(queries).toBe(1);
  });
});
