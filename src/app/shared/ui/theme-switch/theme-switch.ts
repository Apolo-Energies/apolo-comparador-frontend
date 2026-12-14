import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ThemeService } from '../../../core/services/theme.service';

/**
 * Interruptor de tema blanco / negro (sol · luna). Reutilizable en el portal y en el login.
 * Uso: <button type="button" appThemeSwitch></button>
 * Estilos globales en styles.css (.theme-switch). Añade `is-placed` para mostrarlo
 * donde no lo recoloca el layout.
 */
@Component({
  selector: 'button[appThemeSwitch]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'theme-switch',
    role: 'switch',
    'aria-label': 'Tema negro',
    '[attr.aria-checked]': 'theme.isDark()',
    '[attr.title]': "theme.isDark() ? 'Cambiar a tema blanco' : 'Cambiar a tema negro'",
    '(click)': 'theme.toggle()',
  },
  template: `
    <span class="theme-switch__knob" aria-hidden="true"></span>
    <svg class="theme-switch__icon theme-switch__icon--sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>
    <svg class="theme-switch__icon theme-switch__icon--moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/></svg>
  `,
})
export class ThemeSwitchComponent {
  protected readonly theme = inject(ThemeService);
}
