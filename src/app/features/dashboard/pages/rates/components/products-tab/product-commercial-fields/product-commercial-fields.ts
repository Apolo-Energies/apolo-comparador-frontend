import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';
import { ComboboxOption, InputFieldComponent, SelectFieldComponent, SelectOption } from '@apolo-energies/ui';
import { CommercialDraft, CommissionUnit } from '../product-commercial.helpers';

const ALL_BRANDS: ComboboxOption = { id: '', name: 'Todas (catálogo general)' };

// Dropdown always opens below the field; it shrinks/scrolls instead of flipping above.
const BRAND_LIST_POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
];

/**
 * Commission (% or fixed €) and brand visibility fields shared by the create/edit dialogs.
 * The brand picker renders its dropdown through a CDK overlay (not inline/absolute) so opening
 * it doesn't grow the scrollable area of the dialog it sits in.
 */
@Component({
  selector: 'app-product-commercial-fields',
  standalone: true,
  imports: [InputFieldComponent, SelectFieldComponent, OverlayModule],
  templateUrl: './product-commercial-fields.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductCommercialFieldsComponent {
  readonly draft        = model.required<CommercialDraft>();
  readonly brandOptions = input<ComboboxOption[]>([]);

  readonly brandListPositions = BRAND_LIST_POSITIONS;
  // Lets the user clear back to "all brands", same as leaving the old select blank.
  readonly comboOptions = computed<ComboboxOption[]>(() => [ALL_BRANDS, ...this.brandOptions()]);

  readonly brandOpen  = signal(false);
  readonly brandQuery = signal('');

  readonly selectedBrandLabel = computed(() =>
    this.comboOptions().find(o => o.id === this.draft().ownerBrandId)?.name ?? ''
  );
  readonly brandInputValue = computed(() => this.brandOpen() ? this.brandQuery() : this.selectedBrandLabel());
  readonly filteredBrands = computed(() => {
    const q = this.brandQuery().toLowerCase();
    return q ? this.comboOptions().filter(o => o.name.toLowerCase().includes(q)) : this.comboOptions();
  });

  openBrandList(): void { this.brandOpen.set(true); }
  onBrandInput(value: string): void { this.brandQuery.set(value); this.brandOpen.set(true); }
  closeBrandList(): void { this.brandOpen.set(false); this.brandQuery.set(''); }
  selectBrand(opt: ComboboxOption): void {
    this.setOwnerBrand(opt.id);
    this.closeBrandList();
  }
  onOverlayKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') this.closeBrandList();
  }

  // The select's empty placeholder option stands for 'pct'.
  readonly unitOptions: SelectOption[] = [{ value: 'eur', label: 'Importe fijo (€)' }];

  unitValue(): string { return this.draft().unit === 'eur' ? 'eur' : ''; }
  setUnit(unit: string): void {
    const next: CommissionUnit = unit === 'eur' ? 'eur' : 'pct';
    this.draft.update(d => ({ ...d, unit: next }));
  }
  setAmount(amount: string): void { this.draft.update(d => ({ ...d, amount })); }
  setOwnerBrand(ownerBrandId: string | number): void { this.draft.update(d => ({ ...d, ownerBrandId: String(ownerBrandId) })); }
}
