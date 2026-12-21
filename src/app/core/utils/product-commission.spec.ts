import { describe, expect, it } from 'vitest';
import { Product, Tariff } from '../models/provider.model';
import { findTariffProduct, flatCommissionEur } from './product-commission';

const product = (id: number, name: string, extra: Partial<Product> = {}): Product =>
  ({ id, name, tariffId: 1, tariff: null, type: 'Fixed', periods: [], ...extra });

const tariffs = [
  { id: 1, code: '2.0TD', products: [product(1, 'Fijo Snap', { commissionAmountEur: 75 }), product(2, 'Index Coste', { commissionPercentage: 50 })] },
  { id: 2, code: '3.0TD', products: [product(3, 'Index Coste', { commissionPercentage: 40 })] },
] as unknown as Tariff[];

describe('product-commission', () => {
  it('returns the fixed euros of a flat product', () => {
    expect(flatCommissionEur(tariffs, 'Fijo Snap')).toBe(75);
  });

  it('returns undefined for percentage products and unknown names', () => {
    expect(flatCommissionEur(tariffs, 'Index Coste')).toBeUndefined();
    expect(flatCommissionEur(tariffs, 'No existe')).toBeUndefined();
  });

  it('limits the lookup to the tariff code when given', () => {
    expect(findTariffProduct(tariffs, 'Index Coste', '3.0TD')?.id).toBe(3);
    expect(findTariffProduct(tariffs, 'Fijo Snap', '3.0TD')).toBeUndefined();
  });
});
