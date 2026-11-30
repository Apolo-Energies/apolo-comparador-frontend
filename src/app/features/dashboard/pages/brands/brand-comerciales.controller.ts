import { signal } from '@angular/core';
import { AlertService } from '@apolo-energies/ui';
import { BrandService } from '../../../../core/services/brand.service';
import { BrandDelegation } from '../../../../core/models/brand.model';
import { Delegation } from '../../../../core/models/delegation.model';

export interface BrandComercialesCallbacks {
  onSaved: () => void;
}

/**
 * Catálogo de comerciales (Delegaciones de Energy Expert, ya creadas externamente en el
 * portal) disponibles para una marca blanca. Se eligen del mismo catálogo real de EE que usa
 * el picker de Usuarios (app-delegation-picker-modal), no se escribe el DelegationId a mano.
 * PUT /brand/{id}/comerciales reemplaza el set completo, igual que Proveedores/Módulos.
 * Extraído de BrandFormDialogComponent para mantenerlo bajo el límite de líneas (R1).
 */
export class BrandComercialesController {
  constructor(
    private readonly brandService: BrandService,
    private readonly alert: AlertService,
  ) {}

  readonly selected   = signal<BrandDelegation[]>([]);
  readonly saving     = signal(false);
  readonly pickerOpen = signal(false);

  reset(delegations: BrandDelegation[]): void {
    this.selected.set([...delegations]);
    this.saving.set(false);
  }

  openPicker(): void {
    this.pickerOpen.set(true);
  }

  onPickerClosed(): void {
    this.pickerOpen.set(false);
  }

  addFromDelegation(delegation: Delegation): void {
    if (this.selected().some(d => d.delegationId === delegation.id)) {
      this.alert.show('Ese comercial ya está en la lista.', 'error', 3000);
      return;
    }
    this.selected.update(list => [...list, { delegationId: delegation.id, label: delegation.name }]);
    this.pickerOpen.set(false);
  }

  removeRow(index: number): void {
    this.selected.update(list => list.filter((_, i) => i !== index));
  }

  setLabel(index: number, label: string): void {
    this.selected.update(list => list.map((d, i) => i === index ? { ...d, label } : d));
  }

  save(brandId: string, callbacks: BrandComercialesCallbacks): void {
    this.saving.set(true);
    this.brandService.updateComerciales(brandId, this.selected()).subscribe({
      next: () => {
        this.saving.set(false);
        this.alert.show('Comerciales guardados.', 'success', 3000);
        callbacks.onSaved();
      },
      error: () => {
        this.saving.set(false);
        this.alert.show('No se pudieron guardar los comerciales.', 'error', 4000);
      },
    });
  }
}
