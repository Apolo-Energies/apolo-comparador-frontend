import { Product, Tariff } from '../models/provider.model';

/** Product by name, limited to the tariff code when one is given. */
export function findTariffProduct(tariffs: Tariff[], name: string, tariffCode?: string): Product | undefined {
  const scope = tariffCode ? tariffs.filter(t => t.code === tariffCode) : tariffs;
  for (const tariff of scope) {
    const product = tariff.products.find(p => p.name === name);
    if (product) return product;
  }
  return undefined;
}

/** Fixed euros per contract, or undefined when the product pays a percentage. */
export function flatCommissionEur(tariffs: Tariff[], name: string, tariffCode?: string): number | undefined {
  return findTariffProduct(tariffs, name, tariffCode)?.commissionAmountEur ?? undefined;
}
