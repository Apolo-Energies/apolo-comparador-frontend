import { Observable, forkJoin, of, map } from 'rxjs';
import { RatesService } from '../../../../../../core/services/rates.service';

export type CommissionUnit = 'pct' | 'eur';

/** Form draft for commission (% or fixed €) and brand exclusivity ('' = all brands). */
export interface CommercialDraft {
  unit:         CommissionUnit;
  amount:       string;
  ownerBrandId: string;
}

export interface CommercialValues {
  commissionPercentage: number | null;
  commissionAmountEur:  number | null;
  ownerBrandId:         string | null;
}

export const EMPTY_COMMERCIAL = (): CommercialDraft => ({ unit: 'pct', amount: '', ownerBrandId: '' });

export function draftFromValues(v: CommercialValues): CommercialDraft {
  if (v.commissionAmountEur !== null) {
    return { unit: 'eur', amount: String(v.commissionAmountEur), ownerBrandId: v.ownerBrandId ?? '' };
  }
  const amount = v.commissionPercentage !== null ? String(v.commissionPercentage) : '';
  return { unit: 'pct', amount, ownerBrandId: v.ownerBrandId ?? '' };
}

export function parseCommercialDraft(d: CommercialDraft): { ok: true; values: CommercialValues } | { ok: false; error: string } {
  const raw = d.amount.trim();
  const amount = raw === '' ? null : Number(raw.replace(',', '.'));
  const ownerBrandId = d.ownerBrandId || null;

  if (amount !== null && (isNaN(amount) || amount < 0)) return { ok: false, error: 'La comisión debe ser un número ≥ 0' };
  if (d.unit === 'pct' && amount !== null && amount > 100) return { ok: false, error: 'El porcentaje debe estar entre 0 y 100' };
  if (d.unit === 'eur' && amount !== null && amount > 100000) return { ok: false, error: 'La comisión fija no puede superar 100.000 €' };

  return {
    ok: true,
    values: {
      commissionPercentage: d.unit === 'pct' ? amount : null,
      commissionAmountEur:  d.unit === 'eur' ? amount : null,
      ownerBrandId,
    },
  };
}

/** Sends only the patches whose values changed. */
export function saveCommercial$(rates: RatesService, productId: number, next: CommercialValues, prev: CommercialValues): Observable<void> {
  const calls: Observable<void>[] = [];
  if (next.commissionPercentage !== prev.commissionPercentage || next.commissionAmountEur !== prev.commissionAmountEur) {
    calls.push(rates.patchCommission(productId, next.commissionPercentage, next.commissionAmountEur));
  }
  if (next.ownerBrandId !== prev.ownerBrandId) calls.push(rates.patchOwnerBrand(productId, next.ownerBrandId));
  return calls.length ? forkJoin(calls).pipe(map(() => undefined)) : of(undefined);
}
