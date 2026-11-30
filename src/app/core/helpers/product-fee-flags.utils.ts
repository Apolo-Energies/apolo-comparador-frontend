import { environment } from '../../../environments/environment';
import { Product, Tariff } from '../models/provider.model';

export interface ProductFeeFlags {
  supportsFeeEnergia:  boolean;
  supportsFeePotencia: boolean;
}

export const FIXED_NO_ADJUSTMENT_MESSAGE =
  'El producto seleccionado no incluye los servicios de ajuste y su fecha de activación será el 1 de enero.';

/**
 * Coexpal/Renova tienen su propio backend (otra base de productos) y nadie administra ahí
 * Product.supportsFeeEnergia/supportsFeePotencia — por eso siguen bloqueando por NOMBRE, igual
 * que antes de este archivo existir. Solo Apolo usa los flags reales del producto.
 */
const LEGACY_FIXED_NO_ADJUSTMENT_PRODUCTS: readonly string[] = ['Fijo Fácil', 'Fijo Estable', 'Fijo Dyn'];
const LEGACY_FEE_LOCKED_PRODUCTS: readonly string[] = [
  'Fijo Snap Mini', 'Fijo Snap', 'Fijo Snap Maxi', 'Vibra',
  'Promo 3M Lite', 'Promo 3M Pro', 'Promo 3M Plus',
];

function legacyFeeFlags(productName: string): ProductFeeFlags {
  const locked = LEGACY_FIXED_NO_ADJUSTMENT_PRODUCTS.includes(productName)
    || LEGACY_FEE_LOCKED_PRODUCTS.includes(productName);
  return { supportsFeeEnergia: !locked, supportsFeePotencia: !locked };
}

/** Busca el producto exacto de esa tarifa — usar cuando se conoce la tarifa seleccionada. */
export function findProduct(tariffs: Tariff[], tariffCode: string, productName: string): Product | undefined {
  return tariffs.find(t => t.code === tariffCode)?.products.find(p => p.name === productName);
}

/** Para selectores "globales" que aplican un nombre de producto sin tarifa asociada (ej. comparador por lote). */
export function findProductByName(tariffs: Tariff[], productName: string): Product | undefined {
  for (const tariff of tariffs) {
    const product = tariff.products.find(p => p.name === productName);
    if (product) return product;
  }
  return undefined;
}

/** Sin flag explícito del backend (undefined) se asume soportado — no bloquea por falta de dato. */
function toFeeFlags(product: Product | undefined): ProductFeeFlags {
  return {
    supportsFeeEnergia:  product?.supportsFeeEnergia  !== false,
    supportsFeePotencia: product?.supportsFeePotencia !== false,
  };
}

export function getProductFeeFlags(tariffs: Tariff[], tariffCode: string, productName: string): ProductFeeFlags {
  if (environment.clientName !== 'apolo') return legacyFeeFlags(productName);
  return toFeeFlags(findProduct(tariffs, tariffCode, productName));
}

/** Variante sin tarifa, para selectores "globales" (ver findProductByName). */
export function getProductFeeFlagsByName(tariffs: Tariff[], productName: string): ProductFeeFlags {
  if (environment.clientName !== 'apolo') return legacyFeeFlags(productName);
  return toFeeFlags(findProductByName(tariffs, productName));
}
