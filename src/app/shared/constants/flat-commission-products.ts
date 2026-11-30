// Productos "Fijo" que cobran una comisión fija en €uros en vez de fee × kWh.
// Añadir un producto aquí es la ÚNICA edición necesaria: comparator.service.ts,
// select-product.ts (Alta Rápida) y calculator-commission.helpers.ts leen todos
// de este mismo mapa. (El bloqueo de fee del comparador ya NO sale de acá —
// lee Product.supportsFeeEnergia/supportsFeePotencia, ver product-fee-flags.utils.ts.)
export const FLAT_COMMISSION_PRODUCTS: Record<string, number> = {
  'Fijo Snap Mini': 50,
  'Fijo Snap': 75,
  'Fijo Snap Maxi': 100,
  'Vibra': 90,
};

export const FLAT_COMMISSION_PRODUCT_NAMES: readonly string[] = Object.keys(FLAT_COMMISSION_PRODUCTS);
