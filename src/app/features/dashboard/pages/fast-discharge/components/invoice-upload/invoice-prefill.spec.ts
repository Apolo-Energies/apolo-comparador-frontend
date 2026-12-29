import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { InvoicePrefill } from '../../../../../../core/models/invoice-prefill.model';
import { ContractService } from '../../../../../../core/services/contract.service';
import { IbanVerificationService } from '../../../../../../core/services/iban-verification.service';
import { SipsService } from '../../../../../../core/services/sips.service';
import { DataPage } from '../../pages/data/data';
import { SupplyPointPage } from '../../pages/supply-point/supply-point';
import { FastDischargeStore } from '../../store/fast-discharge.store';
import { InvoiceUploadComponent } from './invoice-upload';

const invoice = (over: Partial<InvoicePrefill> = {}): InvoicePrefill => ({
  isGas: false, isCompany: false, holderName: 'María López García',
  personName: { firstName: 'María', surname1: 'López', surname2: 'García' },
  taxId: '48123456G', cups: 'ES0021000012345678LB0F', tariff: '2.0TD',
  supplyAddress: { line: 'Calle Colón 12', streetType: 'Calle', street: 'Colón', number: '12', postalCode: '03001', city: 'Alicante', province: 'Alicante' },
  contractedPowersKw: [4.6, 4.6, 0, 0, 0, 0], missingFields: [], hasUnreadPages: false, ...over,
});
const pdf = (name = 'factura.pdf') => new File(['x'], name);

describe('Alta rápida desde factura', () => {
  let read$: () => any;
  let sips$: () => any;
  let reads = 0;

  beforeEach(() => {
    reads = 0;
    read$ = () => of(invoice());
    sips$ = () => throwError(() => new Error('SIPS caído'));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: IbanVerificationService, useValue: {} },
        { provide: SipsService, useValue: { getByCups: () => sips$() } },
        { provide: ContractService, useValue: {
          readInvoice: () => { reads++; return read$(); },
          getProvinces: (id: number) => of([{ IdProvincia: id, Nombre: 'Alicante' }]),
          getMunicipios: () => of([{ IdPoblacion: 7, Nombre: 'Alacant/Alicante' }, { IdPoblacion: 8, Nombre: 'Elche' }]),
        } },
      ],
    });
    for (const c of [InvoiceUploadComponent, DataPage, SupplyPointPage])
      TestBed.overrideComponent(c as any, { set: { imports: [], template: '', templateUrl: undefined } });
  });

  const create = <T>(c: new (...a: any[]) => T): T => TestBed.createComponent(c).componentInstance;

  it('guarda la factura como documento y descarta el suministro anterior', () => {
    const store = TestBed.inject(FastDischargeStore);
    store.setSupplyPoint({ cups: 'OTRO' } as any);
    create(DataPage).onInvoice({ invoice: invoice(), file: pdf() });
    expect(store.documents().factura_estudio?.name).toBe('factura.pdf');
    expect(store.supplyPoint()).toBeNull();
  });

  it('rechaza otros formatos sin llamar al servidor', () => {
    const c = create(InvoiceUploadComponent);
    c.read(pdf('factura.docx'));
    expect(reads).toBe(0);
    expect(c.error()).toContain('PDF');
  });

  it('una factura de gas o un error no tocan el alta', () => {
    const c = create(InvoiceUploadComponent);
    let emitted = 0;
    c.prefilled.subscribe(() => emitted++);
    read$ = () => of(invoice({ isGas: true }));
    c.read(pdf());
    expect(c.error()).toContain('gas');
    read$ = () => throwError(() => ({ status: 500 }));
    c.read(pdf());
    expect(c.error()).toContain('a mano');
    expect(c.reading()).toBe(false);
    expect(emitted).toBe(0);
    read$ = () => of(invoice());
    c.read(pdf());
    expect(emitted).toBe(1);
  });

  it('rellena los datos del cliente y encuentra el municipio', () => {
    const page = create(DataPage);
    page.email.set('cliente@example.com');
    page.applyInvoice(invoice());
    expect([page.nif(), page.nombre(), page.apellido1(), page.apellido2()]).toEqual(['48123456G', 'María', 'López', 'García']);
    expect([page.cp(), page.provinciaId(), page.municipioId()]).toEqual(['03001', 3, 7]);
    expect(page.email()).toBe('cliente@example.com');
    expect(page.iban()).toBe('');
  });

  it('la primera factura respeta lo escrito a mano; una segunda no mezcla clientes', () => {
    const page = create(DataPage);
    page.direccion.set('Escrita a mano 1');
    page.applyInvoice(invoice({ supplyAddress: null }));
    expect(page.direccion()).toBe('Escrita a mano 1');
    page.applyInvoice(invoice({ isCompany: true, holderName: 'Talleres Prueba S.L.', personName: null, taxId: null, supplyAddress: null }));
    expect(page.isCompany()).toBe(true);
    expect([page.nif(), page.cif(), page.nombre(), page.direccion()]).toEqual(['', '', '', '']);
    expect(page.companyName()).toBe('Talleres Prueba S.L.');
  });

  it('lleva el suministro al paso 2 aunque el SIPS no responda', () => {
    TestBed.inject(FastDischargeStore).setInvoice(invoice(), pdf());
    const page = create(SupplyPointPage);
    expect([page.cups(), page.address(), page.tariffType(), page.p1()]).toEqual(['ES0021000012345678LB0F', 'Calle Colón 12', '2.0TD', 4.6]);
    expect(page.municipioId()).toBe(7);
    expect(page.validationError()).toBe(true);
  });

  it('si el SIPS responde, manda; lo que no trae se queda de la factura', () => {
    sips$ = () => of({ ps: { codigoTarifaATREnVigor: '3.0TD', potenciaContratadaP1: 15000 }, consumos: [] });
    TestBed.inject(FastDischargeStore).setInvoice(invoice(), pdf());
    const page = create(SupplyPointPage);
    expect([page.tariffType(), page.p1(), page.zipCode(), page.municipioId()]).toEqual(['3.0TD', 15, '03001', 7]);
    expect(page.validated()).toBe(true);
  });
});
