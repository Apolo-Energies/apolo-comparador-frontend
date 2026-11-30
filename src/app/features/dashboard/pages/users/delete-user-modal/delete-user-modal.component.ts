import {
  ChangeDetectionStrategy, Component, effect, inject, input, output, signal,
} from '@angular/core';
import { AlertService, ButtonComponent, DialogComponent } from '@apolo-energies/ui';
import { UserService } from '../../../../../core/services/user.service';

@Component({
  selector: 'app-delete-user-modal',
  standalone: true,
  imports: [DialogComponent, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './delete-user-modal.component.html',
})
export class DeleteUserModalComponent {
  readonly open        = input(false);
  readonly userId      = input('');
  readonly userName    = input('');
  readonly closed      = output<void>();
  readonly deleted     = output<void>();
  readonly deactivated = output<void>();

  private readonly userService  = inject(UserService);
  private readonly alertService = inject(AlertService);

  readonly loading = signal(false);
  readonly eliminarDefinitivamente = signal(false);

  constructor() {
    // Sin esto, el toggle quedaba en el último estado al reabrir el modal
    // (incluso para otro usuario) en vez de arrancar siempre en "Dar de baja".
    effect(() => {
      if (this.open()) this.eliminarDefinitivamente.set(false);
    });
  }

  onOpenChange(isOpen: boolean): void {
    if (!isOpen) this.closed.emit();
  }

  onSubmit(): void {
    if (this.eliminarDefinitivamente()) this.onConfirm();
    else this.onDeactivate();
  }

  onDeactivate(): void {
    const id = this.userId();
    if (!id) return;
    this.loading.set(true);
    this.userService.patch(id, { isActive: false }).subscribe({
      next: () => {
        this.alertService.show('Usuario dado de baja correctamente', 'success');
        this.loading.set(false);
        this.deactivated.emit();
        this.closed.emit();
      },
      error: () => {
        this.alertService.show('Error al dar de baja al usuario', 'error');
        this.loading.set(false);
      },
    });
  }

  onConfirm(): void {
    const id = this.userId();
    if (!id) return;
    this.loading.set(true);
    this.userService.delete(id).subscribe({
      next: () => {
        this.alertService.show('Usuario eliminado correctamente', 'success');
        this.loading.set(false);
        this.deleted.emit();
        this.closed.emit();
      },
      error: () => {
        this.alertService.show('Error al eliminar el usuario', 'error');
        this.loading.set(false);
      },
    });
  }
}
