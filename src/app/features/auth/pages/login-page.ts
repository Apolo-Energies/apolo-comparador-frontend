import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import {
  AUTH_CONFIG, AuthService, LoginFormComponent, LoginFormValue, LoginSlide, LoginSliderComponent,
} from '@apolo-energies/auth';
import { AlertComponent, AlertService } from '@apolo-energies/ui';
import { HostBrandService } from '../../../core/services/host-brand.service';
import { applyFavicon } from '../../../core/utils/document-branding';

/**
 * Página de login propia (en vez de usar `apolo-login-page` de la librería directo) para poder
 * agregar el link "¿Olvidaste tu contraseña?" justo debajo del botón, dentro de la misma tarjeta —
 * la librería no expone ningún punto de extensión para eso. Reusa `apolo-login-slider` y
 * `apolo-login-form` (los bloques que sí exporta) y replica la lógica de envío de `LoginPageComponent`.
 *
 * Entrando por el subdominio de una marca blanca ({slug}.apoloenergies.es) muestra su logo en lugar
 * de la imagen del slider, y su favicon y nombre en la pestaña (ver HostBrandService).
 */
@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [LoginSliderComponent, LoginFormComponent, AlertComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login-page.html',
})
export class LoginPage implements OnInit {
  readonly slides        = input<LoginSlide[]>([]);
  readonly titleLine1    = input('Acceder al');
  readonly titleLine2    = input('Panel de Control');
  readonly submitLabel   = input('Iniciar Sesión');
  readonly rememberLabel = input('Recordar contraseña');

  private readonly auth         = inject(AuthService);
  private readonly router       = inject(Router);
  private readonly config       = inject(AUTH_CONFIG);
  private readonly destroyRef   = inject(DestroyRef);
  private readonly alertService = inject(AlertService);
  private readonly hostBrand    = inject(HostBrandService);

  readonly loading = signal(false);

  /** Marca del subdominio (null en el dominio normal o si no existe / está inactiva). */
  readonly brand     = this.hostBrand.config;
  /**
   * La tarjeta del login es siempre oscura (body.dark fijo en index.html, fuera del portal no cambia),
   * así que va el 'logo' de la marca (el de fondo oscuro, como el sidebar); 'logo_secondary'
   * (fondo claro) solo si no hay otro.
   */
  readonly brandLogo = computed(() => {
    const images = this.brand()?.images ?? [];
    return images.find(img => img.kind === 'logo')?.url
      ?? images.find(img => img.kind === 'logo_secondary')?.url
      ?? null;
  });
  /** Hasta saber si hay marca no se pinta el slider, para no enseñar la imagen por defecto un instante. */
  readonly brandPending = signal(!!this.hostBrand.slug);

  ngOnInit(): void {
    if (!this.hostBrand.slug) return;
    this.hostBrand.load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(config => {
        this.brandPending.set(false);
        if (!config) return;
        const favicon = config.images.find(img => img.kind === 'favicon')?.url;
        if (favicon) applyFavicon(favicon);
        if (config.name) document.title = config.name;
      });
  }

  onFormSubmit(value: LoginFormValue): void {
    this.loading.set(true);
    this.auth
      .signIn({ username: value.email, password: value.password })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.loading.set(false);
          this.router.navigateByUrl(this.config.homeRedirect);
        },
        error: () => {
          this.loading.set(false);
          this.alertService.show('Credenciales incorrectas. Por favor, inténtelo de nuevo.', 'error');
        },
      });
  }
}
