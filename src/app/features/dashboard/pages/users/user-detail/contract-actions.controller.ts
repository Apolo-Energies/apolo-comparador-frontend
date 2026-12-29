import { signal } from '@angular/core';
import { AlertService } from '@apolo-energies/ui';
import { ContractService } from '../../../../../core/services/contract.service';

export interface ContractActionsDeps {
  getContractId: () => string | undefined;
  onSuccess: () => void;
  onClosePreview: () => void;
}

/**
 * State and handler for the send-contract action on the user detail page.
 * Plain class without Angular DI, instantiated by `UserDetailPageComponent`.
 */
export class ContractActionsController {
  readonly requestingContract = signal(false);

  constructor(
    private readonly contractService: ContractService,
    private readonly alertService: AlertService,
    private readonly deps: ContractActionsDeps,
  ) {}

  handleRequestContract(): void {
    const contractId = this.deps.getContractId();
    if (!contractId) return;
    this.requestingContract.set(true);
    this.contractService.sendContract(contractId).subscribe({
      next: () => {
        this.alertService.show('Solicitud enviada correctamente', 'success');
        this.requestingContract.set(false);
        this.deps.onClosePreview();
        this.deps.onSuccess();
      },
      error: () => {
        this.alertService.show('Error al solicitar el contrato', 'error');
        this.requestingContract.set(false);
      },
    });
  }
}
