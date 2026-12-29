import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Crumb } from '../breadcrumbs';
import { HOME_URL } from '../layout.helpers';
import { DashStatsService } from '../../core/services/dash-stats.service';
import { ThemeService } from '../../core/services/theme.service';
import { CollaboratorScopeService } from '../../core/services/collaborator-scope.service';
import { ViewAsService } from '../../core/services/view-as.service';
import { NavSectionsService } from '../nav-sections.service';
import { PopoverDirective } from '../../shared/ui/popover/popover';

const PERIODOS = [{ d: 7, l: 'Últimos 7 días' }, { d: 30, l: 'Últimos 30 días' }, { d: 90, l: 'Últimos 90 días' }];

/**
 * Barra superior del portal (diseño «noche»): migas y título a la izquierda; a la derecha el
 * periodo y el rango (solo en el Panel), «Alta rápida», el tema blanco/negro y «···» (más opciones).
 * En móvil lleva también el botón que abre el menú.
 */
@Component({
  selector: 'app-top-bar',
  imports: [RouterLink, PopoverDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './top-bar.css',
  template: `
    <header class="nt">
      <div class="nt-l">
        <button type="button" class="btn btn--icon md:hidden" (click)="menu.emit()" aria-label="Abrir el menú" aria-haspopup="dialog">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>
        </button>
        <div>
          @if (trail().length > 1) {
            <ol class="nt-crumbs" aria-label="Ruta de navegación">
              @for (c of trail().slice(0, -1); track $index) {
                <li>
                  @if (c.url) { <a [routerLink]="c.url" [queryParams]="c.queryParams ?? null">{{ c.label }}</a> } @else { <span>{{ c.label }}</span> }
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
                </li>
              }
            </ol>
          }
          <h1>{{ title() }}</h1>
        </div>
      </div>
      <div class="nt-r">
        @if (isPanel()) {
          <div class="nt-pop" [appPopover]="perOpen()" (dismiss)="perOpen.set(false)">
            <button type="button" class="btn" (click)="perOpen.set(!perOpen()); moreOpen.set(false)" [attr.aria-expanded]="perOpen()" aria-controls="nt-per">
              {{ perLabel() }}<svg class="nt-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>
            </button>
            @if (perOpen()) {
              <div id="nt-per" class="ap-menu ap-menu--down" role="group" aria-label="Periodo">
                @for (p of periodos; track p.d) {
                  <button type="button" [attr.aria-pressed]="stats.days() === p.d" (click)="stats.days.set(p.d); perOpen.set(false)">
                    <span class="ap-menu__grow">{{ p.l }}</span>
                    @if (stats.days() === p.d) { <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg> }
                  </button>
                }
              </div>
            }
          </div>
          <span class="btn btn--static nt-hide-sm">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>{{ rango() }}
          </span>
        }
        @if (quickUrl()) {
          <a class="btn" [routerLink]="quickUrl()" title="Alta rápida: nuevo contrato de luz o gas" aria-label="Alta rápida: nuevo contrato de luz o gas">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/></svg><span class="nt-hide-sm">Alta rápida</span>
          </a>
        }
        <div class="nt-tone" role="group" aria-label="Modo de color">
          <button type="button" [attr.aria-pressed]="!theme.isDark()" (click)="theme.isDark() && theme.toggle()" aria-label="Modo blanco" title="Modo blanco">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>
          </button>
          <button type="button" [attr.aria-pressed]="theme.isDark()" (click)="!theme.isDark() && theme.toggle()" aria-label="Modo negro" title="Modo negro">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>
          </button>
        </div>
        <!-- Más opciones (···): accesos a Contratos y Resumen, según los permisos del menú, y salir de «ver como». -->
        @if (hasMore()) {
        <div class="nt-pop" [appPopover]="moreOpen()" (dismiss)="moreOpen.set(false)">
          <button type="button" class="btn btn--icon" (click)="moreOpen.set(!moreOpen()); perOpen.set(false)" [attr.aria-expanded]="moreOpen()" aria-controls="nt-more" aria-label="Más opciones">
            <svg viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true"><circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/></svg>
          </button>
          @if (moreOpen()) {
            <div id="nt-more" class="ap-menu ap-menu--down-r">
              @if (hasContracts()) { <a [routerLink]="contractsUrl" (click)="moreOpen.set(false)">Ver contratos</a> }
              @if (hasResumen()) { <a [routerLink]="resumenUrl" (click)="moreOpen.set(false)">Ver resumen</a> }
              @if (scope.current()) {
                <button type="button" [disabled]="viewAs.busy()" (click)="scope.select(null); moreOpen.set(false)">Quitar filtro de colaborador</button>
              }
            </div>
          }
        </div>
        }
      </div>
    </header>
  `,
})
export class TopBarComponent {
  readonly url = input<string | null>('');
  readonly crumbs = input<Crumb[]>([]);
  readonly quickUrl = input<string | null>(null);
  readonly menu = output<void>();

  readonly stats = inject(DashStatsService);
  readonly theme = inject(ThemeService);
  readonly periodos = PERIODOS;
  readonly perOpen = signal(false);
  readonly moreOpen = signal(false);
  readonly scope = inject(CollaboratorScopeService);
  readonly viewAs = inject(ViewAsService);
  private readonly nav = inject(NavSectionsService);
  readonly contractsUrl = '/dashboard/contratos/contratos';
  readonly resumenUrl = '/dashboard/resumen';
  readonly hasContracts = computed(() => this.nav.allows(this.contractsUrl));
  readonly hasResumen = computed(() => this.nav.allows(this.resumenUrl));
  /** Sin ninguna opción (sin Contratos ni Resumen y fuera de «ver como») no se pinta el botón. */
  readonly hasMore = computed(() => this.hasContracts() || this.hasResumen() || !!this.scope.current());

  private readonly path = computed(() => (this.url() ?? '').split(/[?#]/)[0]);
  readonly isPanel = computed(() => this.path() === HOME_URL || this.path() === '/dashboard');
  readonly trail = computed<Crumb[]>(() => (this.isPanel() ? [] : this.crumbs()));
  readonly title = computed(() => {
    if (this.isPanel()) return 'Hola de nuevo';
    const t = this.trail();
    return t.length ? t[t.length - 1].label : 'Apolo Energies';
  });
  readonly perLabel = computed(() => PERIODOS.find(p => p.d === this.stats.days())?.l ?? '');
  readonly rango = computed(() => {
    const to = new Date(), from = new Date(to.getTime() - (this.stats.days() - 1) * 86400000);
    const f = (d: Date, y: boolean) => new Intl.DateTimeFormat('es-ES', y ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' }).format(d).replace(/\./g, '');
    return `${f(from, from.getFullYear() !== to.getFullYear())} – ${f(to, true)}`;
  });

}
