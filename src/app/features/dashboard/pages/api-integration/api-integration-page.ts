import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ButtonComponent, InputFieldComponent } from '@apolo-energies/ui';
import { PartnerDocsService } from '../../../../core/services/partner-docs.service';

/**
 * Integración API (dentro del dashboard, autenticado): el usuario escribe su
 * API key, se verifica que sea de SU PROPIA marca (POST /brand/api-credentials/verify,
 * nunca acepta la de otra marca aunque sea válida), y recién ahí se embebe el
 * Scalar real (scopeado solo a los 3 endpoints de partner). No hay forma de
 * leer la key guardada de vuelta (ni acá ni en el backend), así que sigue
 * pidiéndola a mano.
 */
@Component({
  selector: 'app-api-integration-page',
  standalone: true,
  imports: [ButtonComponent, InputFieldComponent],
  templateUrl: './api-integration-page.html',
  styleUrl: './api-integration-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApiIntegrationPage {
  private readonly docsService = inject(PartnerDocsService);
  private readonly sanitizer   = inject(DomSanitizer);

  readonly apiKey   = signal('');
  readonly loading  = signal(false);
  readonly error    = signal(false);
  readonly unlocked = signal(false);

  readonly apiReferenceUrl = computed<SafeResourceUrl | null>(() =>
    this.unlocked()
      ? this.sanitizer.bypassSecurityTrustResourceUrl(this.docsService.getApiReferenceUrl(this.apiKey().trim()))
      : null,
  );

  readonly apiReferenceReadonlyUrl = computed<SafeResourceUrl | null>(() =>
    this.unlocked()
      ? this.sanitizer.bypassSecurityTrustResourceUrl(this.docsService.getApiReferenceReadonlyUrl())
      : null,
  );

  setApiKey(value: string): void {
    this.apiKey.set(value);
  }

  check(): void {
    const key = this.apiKey().trim();
    if (!key) return;

    this.loading.set(true);
    this.error.set(false);
    this.docsService.verifyOwnApiCredential(key).subscribe({
      next: res => {
        this.loading.set(false);
        this.unlocked.set(res.authorized);
        if (!res.authorized) this.error.set(true);
      },
      error: () => {
        this.loading.set(false);
        this.error.set(true);
      },
    });
  }

  reset(): void {
    this.unlocked.set(false);
    this.error.set(false);
    this.apiKey.set('');
  }
}
