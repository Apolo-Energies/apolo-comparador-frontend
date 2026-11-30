import { signal } from '@angular/core';
import { AlertService } from '@apolo-energies/ui';
import { UserService } from '../../../../../core/services/user.service';
import { UserApiCredential } from '../../../../../core/models/user-detail.model';

/**
 * API key personal de un colaborador raíz sin marca, para que integre directo con la API
 * (Master only — emisión manual, una por una, desde el detalle de ese colaborador). Mismo
 * mecanismo que BrandApiCredentialsController; la rawKey solo existe en memoria tras crearla.
 */
export class UserApiCredentialsController {
  constructor(
    private readonly userService: UserService,
    private readonly alert: AlertService,
  ) {}

  readonly credentials       = signal<UserApiCredential[]>([]);
  readonly loading           = signal(false);
  readonly label             = signal('');
  readonly creating          = signal(false);
  readonly justCreatedRawKey = signal<string | null>(null);

  reset(): void {
    this.credentials.set([]);
    this.loading.set(false);
    this.label.set('');
    this.creating.set(false);
    this.justCreatedRawKey.set(null);
  }

  load(userId: string): void {
    this.loading.set(true);
    this.userService.listApiCredentials(userId).subscribe({
      next: list => { this.credentials.set(list); this.loading.set(false); },
      error: () => { this.credentials.set([]); this.loading.set(false); },
    });
  }

  create(userId: string): void {
    this.creating.set(true);
    this.userService.createApiCredential(userId, this.label().trim() || undefined).subscribe({
      next: res => {
        this.creating.set(false);
        this.label.set('');
        this.justCreatedRawKey.set(res.rawKey);
        this.load(userId);
      },
      error: () => {
        this.creating.set(false);
        this.alert.show('No se pudo crear la clave.', 'error', 4000);
      },
    });
  }

  dismissRawKey(): void {
    this.justCreatedRawKey.set(null);
  }

  revoke(credentialId: string, userId: string): void {
    if (!confirm('¿Revocar esta clave? Dejará de funcionar de inmediato.')) return;
    this.userService.revokeApiCredential(credentialId).subscribe({
      next: () => { this.alert.show('Clave revocada.', 'success', 3000); this.load(userId); },
      error: () => this.alert.show('No se pudo revocar la clave.', 'error', 4000),
    });
  }
}
