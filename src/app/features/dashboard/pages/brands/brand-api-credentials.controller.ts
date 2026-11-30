import { signal } from '@angular/core';
import { AlertService } from '@apolo-energies/ui';
import { BrandService } from '../../../../core/services/brand.service';
import { BrandApiCredential } from '../../../../core/models/brand.model';

/**
 * API keys por marca blanca, para integraciones externas (Master only).
 * La rawKey solo existe en memoria tras crearla — nunca se persiste ni se
 * puede recuperar después, ni acá ni en el backend. Extraído de
 * BrandFormDialogComponent para mantenerlo bajo el límite de líneas (R1).
 */
export class BrandApiCredentialsController {
  constructor(
    private readonly brandService: BrandService,
    private readonly alert: AlertService,
  ) {}

  readonly credentials       = signal<BrandApiCredential[]>([]);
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

  load(brandId: string): void {
    this.loading.set(true);
    this.brandService.listApiCredentials(brandId).subscribe({
      next: list => { this.credentials.set(list); this.loading.set(false); },
      error: () => { this.credentials.set([]); this.loading.set(false); },
    });
  }

  /** onCreated: hook para que el dialog active el módulo "Integración API" de la marca. */
  create(brandId: string, onCreated?: () => void): void {
    this.creating.set(true);
    this.brandService.createApiCredential(brandId, this.label().trim() || undefined).subscribe({
      next: res => {
        this.creating.set(false);
        this.label.set('');
        this.justCreatedRawKey.set(res.rawKey);
        this.load(brandId);
        onCreated?.();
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

  revoke(credentialId: string, brandId: string): void {
    if (!confirm('¿Revocar esta clave? Dejará de funcionar de inmediato.')) return;
    this.brandService.revokeApiCredential(credentialId).subscribe({
      next: () => { this.alert.show('Clave revocada.', 'success', 3000); this.load(brandId); },
      error: () => this.alert.show('No se pudo revocar la clave.', 'error', 4000),
    });
  }
}
