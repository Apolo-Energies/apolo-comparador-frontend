import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CollaboratorOption, CollaboratorScopeService } from '../../../core/services/collaborator-scope.service';
import { CollaboratorDialogComponent } from '../collaborator-dialog/collaborator-dialog';
import { ViewAsService } from '../../../core/services/view-as.service';

/**
 * Hospeda el modal "Ver como colaborador": vive una sola vez en el layout. Se abre desde el
 * botón de la cabecera o el ítem del sidebar "APOLO ENERGIES → Colaborador" (openCollaboratorDialogGuard).
 */
@Component({
  selector: 'app-collaborator-scope-selector',
  standalone: true,
  imports: [CollaboratorDialogComponent],
  templateUrl: './collaborator-scope-selector.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollaboratorScopeSelectorComponent {
  readonly scope = inject(CollaboratorScopeService);
  readonly viewAs = inject(ViewAsService);

  onClose(): void {
    this.scope.closeDialog();
  }

  onSelect(option: CollaboratorOption | null): void {
    this.scope.select(option);
  }
}
