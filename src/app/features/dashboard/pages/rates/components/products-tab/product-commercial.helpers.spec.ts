import { describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { RatesService } from '../../../../../../core/services/rates.service';
import { draftFromValues, parseCommercialDraft, saveCommercial$ } from './product-commercial.helpers';

const none = { commissionPercentage: null, commissionAmountEur: null, ownerBrandId: null };

describe('product-commercial.helpers', () => {
  it('parses a fixed euro commission and clears the percentage', () => {
    const r = parseCommercialDraft({ unit: 'eur', amount: '75,5', ownerBrandId: 'b1' });
    expect(r).toEqual({ ok: true, values: { commissionPercentage: null, commissionAmountEur: 75.5, ownerBrandId: 'b1' } });
  });

  it('rejects percentages above 100 and negative amounts', () => {
    expect(parseCommercialDraft({ unit: 'pct', amount: '120', ownerBrandId: '' }).ok).toBe(false);
    expect(parseCommercialDraft({ unit: 'eur', amount: '-1', ownerBrandId: '' }).ok).toBe(false);
  });

  it('opens a euro product in euro mode', () => {
    expect(draftFromValues({ ...none, commissionAmountEur: 90 })).toEqual({ unit: 'eur', amount: '90', ownerBrandId: '' });
  });

  it('only sends the patches that changed', () => {
    const rates = { patchCommission: vi.fn(() => of(undefined)), patchOwnerBrand: vi.fn(() => of(undefined)) };
    saveCommercial$(rates as unknown as RatesService, 7, { ...none, ownerBrandId: 'b1' }, none).subscribe();
    expect(rates.patchCommission).not.toHaveBeenCalled();
    expect(rates.patchOwnerBrand).toHaveBeenCalledWith(7, 'b1');
  });
});
