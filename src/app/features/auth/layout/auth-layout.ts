import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, effect, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { ThemeService } from '../../../core/services/theme.service';
import { ThemeSwitchComponent } from '../../../shared/ui/theme-switch/theme-switch';

/**
 * Marco del login. Usa el mismo tema blanco / negro que el portal (mismo ThemeService y
 * misma preferencia guardada), con el interruptor en la esquina superior derecha.
 */
@Component({
  selector: 'app-auth-layout',
  imports: [RouterOutlet, ThemeSwitchComponent],
  templateUrl: './auth-layout.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthLayout {
  private readonly theme = inject(ThemeService);

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    effect(() => {
      const dark = this.theme.isDark();
      document.body.classList.toggle('portal-dark', dark);
      document.body.classList.toggle('portal-light', !dark);
    });
    inject(DestroyRef).onDestroy(() => {
      // Si ya entró al portal, el layout gestiona las clases: no tocarlas.
      if (this.theme.portalActive()) return;
      document.body.classList.remove('portal-light', 'portal-dark');
      document.documentElement.classList.remove('portal-boot-light', 'portal-boot-dark');
    });
  }
}
