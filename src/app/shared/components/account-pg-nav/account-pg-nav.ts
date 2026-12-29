import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NavSectionsService } from '../../../layout/nav-sections.service';
import { RefreshTokenService } from '../../../core/services/refresh-token.service';

type TeamSection = 'comerciales' | 'comisiones';

const TEAM = [
  { key: 'comerciales' as const, label: 'Comerciales', url: '/dashboard/settings/my-comercials' },
  { key: 'comisiones' as const,  label: 'Comisiones',  url: '/dashboard/settings/sub-user-commissions' },
];

const SUBTITLES: Record<TeamSection, string> = {
  comerciales: 'Comerciales de su equipo: créelos y gestiónelos aquí.',
  comisiones:  'Comisiones de los comerciales de su equipo.',
};

/**
 * Cabecera de «Cuenta» (diseño de página .pg) para las pantallas del equipo del colaborador:
 * Datos · Documentación · Comerciales · Comisiones. Misma lógica que `app-account-hub-nav`,
 * que no se toca porque la usa el detalle de usuario (pantalla excluida).
 * Las pestañas de equipo salen de NavSectionsService: es la única fuente de permisos del menú
 * (roles + módulos de la marca), así que no se repite aquí esa lógica.
 */
@Component({
  selector: 'app-account-pg-nav',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <header class="pg-head">
      <div>
        <h1>Cuenta</h1>
        <p>{{ subtitle() }}</p>
      </div>
    </header>
    <nav class="pg-tabs" aria-label="Secciones de la cuenta">
      @for (t of tabs(); track t.key) {
        <a [routerLink]="t.url" [queryParams]="t.query" [class.is-on]="section() === t.key"
           [attr.aria-current]="section() === t.key ? 'page' : null">{{ t.label }}</a>
      }
    </nav>
  `,
})
export class AccountPgNavComponent {
  readonly section = input.required<TeamSection>();

  private readonly nav = inject(NavSectionsService);
  private readonly token = inject(RefreshTokenService);
  private readonly meId = this.token.getUserIdFromToken() ?? '';

  readonly subtitle = computed(() => SUBTITLES[this.section()]);

  readonly tabs = computed(() => {
    const profileUrl = `/dashboard/settings/users/${this.meId}`;
    const allowed = new Set(this.nav.tools().flatMap(t => t.children.map(c => c.url)));
    return [
      { key: 'datos', label: 'Datos', url: profileUrl, query: null as Record<string, string> | null },
      { key: 'documentacion', label: 'Documentación', url: profileUrl, query: { seccion: 'documentacion' } as Record<string, string> | null },
      ...TEAM.filter(t => allowed.has(t.url)).map(t => ({ ...t, query: null as Record<string, string> | null })),
    ];
  });
}
