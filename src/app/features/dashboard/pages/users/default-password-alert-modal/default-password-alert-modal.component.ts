import {
  ChangeDetectionStrategy, Component, effect, inject, input, output, signal,
} from '@angular/core';
import { AlertService, ButtonComponent, DialogComponent } from '@apolo-energies/ui';
import { UserService } from '../../../../../core/services/user.service';

@Component({
  selector: 'app-default-password-alert-modal',
  standalone: true,
  imports: [DialogComponent, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './default-password-alert-modal.component.html',
})
export class DefaultPasswordAlertModalComponent {
  readonly open   = input(false);
  readonly closed = output<void>();

  private readonly userService  = inject(UserService);
  private readonly alertService = inject(AlertService);

  /** null = todavía contando (o falló, ver countError). */
  readonly total      = signal<number | null>(null);
  readonly countError = signal(false);
  readonly sending    = signal(false);

  constructor() {
    // Se cuenta solo al abrir: el servidor comprueba usuario por usuario y tarda unos segundos.
    effect((onCleanup) => {
      if (!this.open()) return;
      this.total.set(null);
      this.countError.set(false);
      const sub = this.userService.countDefaultPasswords().subscribe({
        next:  ({ total }) => this.total.set(total),
        error: () => this.countError.set(true),
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  onOpenChange(isOpen: boolean): void {
    if (!isOpen) this.closed.emit();
  }

  onSend(): void {
    if (this.sending() || !this.total()) return;
    this.sending.set(true);
    this.userService.notifyDefaultPasswords().subscribe({
      next: () => {
        this.sending.set(false);
        this.alertService.show('Envío iniciado. Los correos saldrán en los próximos minutos.', 'success');
        this.closed.emit();
      },
      error: () => {
        this.sending.set(false);
        this.alertService.show('No se pudo iniciar el envío', 'error');
      },
    });
  }
}
