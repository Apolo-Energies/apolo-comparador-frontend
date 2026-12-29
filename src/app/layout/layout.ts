import { SideNavComponent } from './side-nav';
import { NocheTopComponent } from './noche-top';
import { setNocheRemap } from './noche-remap';
import { NocheToneService } from './noche-tone.service';
import { afterEveryRender, afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, PLATFORM_ID, signal, untracked, viewChild } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { RouterOutlet, Router, RouterLink, NavigationEnd } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { ApoloSidebar } from '@apolo-energies/sidebar';
import { ApoloHeader, HeaderWelcomeContent, HeaderActionLink, UserMenuItem } from '@apolo-energies/header';
import { AuthService } from '@apolo-energies/auth';
import { chevronDownIcon, chevronRightIcon, CircleIcon, CompassIcon, InfoIcon, ListIcon, LogoutIcon, StarIcon, UiIconSource, UserIcon } from '@apolo-energies/icons';
import { getUserRoles } from '../core/helpers/auth.utils';
import { environment } from '../../environments/environment';
import { RefreshTokenService } from '../core/services/refresh-token.service';
import { OpportunityCountsStore } from '../core/services/opportunity-counts.store';
import { GlobalLoadingService } from '../core/services/global-loading.service';
import { BrandModulesService } from '../core/services/brand-modules.service';
import { BrandLoaderComponent } from '../shared/components/brand-loader/brand-loader.component';
import { CollaboratorScopeService } from '../core/services/collaborator-scope.service';
import { CollaboratorScopeSelectorComponent } from '../shared/components/collaborator-scope-selector/collaborator-scope-selector';
import { ViewAsService, clearMasterTokenCopy } from '../core/services/view-as.service';
import { MessageService } from 'primeng/api';
import { NavSectionsService } from './nav-sections.service';
import { buildCrumbs } from './breadcrumbs';
import { HOME_URL } from './layout.helpers';
import { ThemeService } from '../core/services/theme.service';
import { ThemeSwitchComponent } from '../shared/ui/theme-switch/theme-switch';
import { OpportunitiesBadgeController } from './opportunities-badge.controller';
import { VistaPickerComponent } from './vista-picker';
import { MenuExtrasComponent } from './menu-extras';
import { BrandThemeController } from './brand-theme.controller';
import { OnboardingTourService } from '../shared/components/onboarding-tour/onboarding-tour.service';
import { OnboardingTourController } from './onboarding-tour.controller';
import { TOUR_MENU_ITEM_ID } from './onboarding-tour-steps';

/** SVG vacío (transparente) — placeholder de logoSrc mientras se resuelve la marca del colaborador. */
const TRANSPARENT_LOGO_PLACEHOLDER = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=';

const WELCOME: HeaderWelcomeContent = {
  title: 'Bienvenido al portal de colaboradores de Apolo Energies.',
  subtitle: 'Tu panel de control para gestionar clientes, analizar consumos y acceder a insights clave del mercado energético.',
  icon: { type: 'apolo', icon: InfoIcon, size: 20, className: 'text-primary-button', strokeWidth: 0.2 },
};

/** Contadores del menú con separador de miles (1.231), igual que en Inicio. */
const COUNT_FMT = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);

@Component({
  selector: 'app-layout',
  imports: [NocheTopComponent, SideNavComponent, MenuExtrasComponent, VistaPickerComponent, ThemeSwitchComponent, RouterOutlet, RouterLink, ApoloSidebar, ApoloHeader, BrandLoaderComponent, CollaboratorScopeSelectorComponent, DatePipe],
  templateUrl: './layout.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Layout {
  private auth = inject(AuthService);
  private router = inject(Router);
  private http = inject(HttpClient);
  private refreshTokenService = inject(RefreshTokenService);
  private readonly nocheTone = inject(NocheToneService);
  private countsStore = inject(OpportunityCountsStore);
  private brandModules = inject(BrandModulesService);
  private platformId = inject(PLATFORM_ID);
  private destroyRef = inject(DestroyRef);
  private tour = inject(OnboardingTourService);
  readonly globalLoading = inject(GlobalLoadingService);
  private nav = inject(NavSectionsService);
  readonly theme = inject(ThemeService);

  readonly isApolo = environment.features.userDetail;

  /** Escudo de los loaders del layout según el tema: negro sobre blanco, blanco sobre negro. */
  readonly loaderLogoUrl = computed(() => this.theme.isDark() ? '/apolo/isotipo_blanco.svg' : '/apolo/Isotipo_Oscuro.svg');

  readonly currentUrl = toSignal(
    this.router.events.pipe(map(() => this.router.url)),
    { initialValue: this.router.url }
  );

  readonly mobileOpen    = signal(false);
  readonly loggingOut    = signal(false);

  // ── Menú lateral acoplado ──────────
  // En escritorio el sidebar ocupa su propia columna y desplaza el contenido (no lo tapa).
  // Tres modos, elegidos en la barra superior y recordados entre sesiones:
  // completo, solo iconos (compacto) u oculto. En móvil se sigue usando el drawer del paquete.
  // Barras superior y lateral: versión 4 «Unificada», elegida por Javi (15-12-2026). Estilos en styles.css (body[data-bars="4"]).
  private readonly _barsFx = typeof document !== 'undefined' ? (document.body.dataset['bars'] = '4') : null;
  // Estilo del vídeo de referencia (18-12-2026, rama estilo-video-oscuro): todo el portal en negro, menú
  // con selector de cartera y Panel en rejilla con líneas finas. Estilos en src/noche.css.
  private readonly _skinFx = typeof document !== 'undefined' ? (document.body.dataset['skin'] = 'noche') : null;
  /** Migas completas para la barra superior (también en Contratos, Comparador y SIPS). */
  readonly ntCrumbs = computed(() => buildCrumbs(this.currentUrl(), this.refreshTokenService.getUserIdFromToken()?.toString() ?? null,
    environment.features.userDetail && this.brandModules.brandAllows('comparator')));
  // Versiones del menú lateral para comparar (estilos en styles.css, body[data-menu]).
  readonly menuVs = [{ id: '1', l: 'Actual' }, { id: '23', l: 'Nítido' }, { id: '24', l: 'Nítido, fuente del sistema' }];
  private readonly menuExtras = viewChild(MenuExtrasComponent);
  readonly menuV = signal('30'); // Menú propio «lista con separadores» (side-nav.ts), fijado por Javi el 16-12-2026.
  private readonly _menuFx = effect(() => { const v = this.menuV(); if (typeof document !== 'undefined') document.body.dataset['menu'] = v; });
  setMenuV(v: string): void { this.menuV.set(v); try { localStorage.setItem('apolo-menu-v', v); } catch { /* sin almacenamiento */ } }
  // Estilo del vídeo: el menú no se puede cerrar (Javi, 18-12-2026); siempre completo en escritorio.
  readonly menuMode = signal<MenuMode>('expanded');
  readonly menuOpen = computed(() => this.menuMode() !== 'hidden');
  readonly menuModes: { mode: MenuMode; label: string }[] = [
    { mode: 'expanded', label: 'Menú completo' },
    { mode: 'compact',  label: 'Menú solo con iconos' },
    { mode: 'hidden',   label: 'Ocultar menú' },
  ];
  private readonly themeSwitch = viewChild('themeSwitch', { read: ElementRef<HTMLButtonElement> });
  private readonly themeFallback = viewChild<ElementRef<HTMLElement>>('themeFallback');
  private readonly menuModesEl = viewChild<ElementRef<HTMLElement>>('menuModesEl');
  private readonly scopePicker = viewChild<ElementRef<HTMLElement>>('scopePicker');
  private readonly quickAddEl = viewChild<ElementRef<HTMLElement>>('quickAdd');

  /**
   * "Ver como colaborador": herramienta del Master, en todas las páginas (la vista cambia el
   * portal entero). Dentro de la vista el token es del colaborador, así que se sigue mostrando
   * para poder cambiar o volver.
   */
  readonly scope = inject(CollaboratorScopeService);
  readonly viewAs = inject(ViewAsService);
  private readonly messages = inject(MessageService);
  readonly showScopePicker = computed(() =>
    this.viewAs.active() || getUserRoles(this.auth.currentUser()).includes('Master'));
  /** "Alta rápida" en la cabecera: en todas las páginas menos el Panel de control (ya lo tiene en la banda) y el propio alta. */
  readonly showQuickAdd = computed(() => {
    const path = (this.currentUrl() ?? '').split(/[?#]/)[0];
    return !path.startsWith('/dashboard/fast-discharge');
  });
  /** El picker "Ver como" (Administrador/Colaborador/Marca blanca) estorba dentro del propio alta. */
  readonly showVistaPicker = computed(() => {
    const path = (this.currentUrl() ?? '').split(/[?#]/)[0];
    return !path.startsWith('/dashboard/fast-discharge') && !path.startsWith('/dashboard/altaRapida');
  });
  /** true cuando los botones del menú ya están en la cabecera: la barra de migas vacía no ocupa sitio. */
  readonly menuModesPlaced = signal(false);
  readonly isDesktop = signal(true);
  /** Migas de pan: se recalculan con la URL. */
  readonly crumbs = computed(() => ['/dashboard/contratos', '/dashboard/comparator', '/dashboard/sips'].some(p => (this.currentUrl() ?? '').startsWith(p)) ? [] : // Contratos sin migas (Javi, 16-12-2026)
    buildCrumbs(this.currentUrl(), this.refreshTokenService.getUserIdFromToken()?.toString() ?? null,
      environment.features.userDetail && this.brandModules.brandAllows('comparator')));

  // Pending opportunities por tipo (Luz/Gas) + marcador DOM del badge en el
  // sidebar. Estado y llamadas al servicio viven en el controller (R1); no se
  // exponen signals porque el template no los usa directamente (solo afectan
  // custom properties CSS via el effect() de abajo).
  private readonly oppBadge = new OpportunitiesBadgeController({
    countsStore: this.countsStore,
    auth: this.auth,
    router: this.router,
    destroyRef: this.destroyRef,
  });

  // Si el colaborador pertenece a una marca blanca, reemplaza el logo del
  // header/sidebar y el favicon de la pestaña por los de esa marca.
  private readonly brandTheme = new BrandThemeController({
    brandModules: this.brandModules,
  });

  private readonly tourController = new OnboardingTourController({
    tour: this.tour,
    refreshTokenService: this.refreshTokenService,
    quickAction: () => this.quickAction(),
    inViewAs: () => this.viewAs.active(),
  });

  constructor() {
    this.router.events
      .pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.mobileOpen.set(false));

    if (!isPlatformBrowser(this.platformId)) return;

    this.viewAs.watchExpiry();
    const notice = this.viewAs.takeNotice();
    if (notice) queueMicrotask(() => this.messages.add({ severity: 'info', summary: 'Ver como colaborador', detail: notice, life: 6000 }));

    // Tema del portal: clase en <body> para que modales, drawers y overlays
    // (fuera del layout) también la hereden. Se retiran al salir, así el login sigue como estaba.
    effect(() => {
      const dark = this.theme.isDark();
      document.body.classList.toggle('portal-dark', dark);
      document.body.classList.toggle('portal-light', !dark);
    });
    this.theme.portalActive.set(true);
    // Estilo del vídeo: negro por defecto, blanco con el selector de la barra superior (NocheToneService).
    // En negro se pasan a oscuro los colores claros escritos a mano en las hojas de cada pantalla (noche-remap.ts).
    effect(() => {
      const t = this.nocheTone.tone();
      this.theme.stored.set(t);
      document.body.dataset['tone'] = t;
      setNocheRemap(t === 'dark');
    });
    this.destroyRef.onDestroy(() => {
      document.body.classList.remove('portal-light', 'portal-dark', 'logo-invert');
      // Clases puestas por index.html antes de arrancar: fuera del portal no aplican.
      document.documentElement.classList.remove('portal-boot-light', 'portal-boot-dark');
      this.theme.portalActive.set(false);
    });
    effect(() => {
      const tenantLogo = !this.brandTheme.logoUrl();
      document.body.classList.toggle('logo-invert', tenantLogo && environment.invertLogoOnLight && !this.theme.isDark());
    });

    const desktopMq = window.matchMedia('(min-width: 768px)');
    this.isDesktop.set(desktopMq.matches);
    const onDesktop = (e: MediaQueryListEvent) => this.isDesktop.set(e.matches);
    desktopMq.addEventListener('change', onDesktop);
    this.destroyRef.onDestroy(() => {
      desktopMq.removeEventListener('change', onDesktop);
    });
    this.brandTheme.load();
    if (environment.features.opportunities) {
      this.oppBadge.refresh();
      afterNextRender(() => this.oppBadge.setupDomMarker());
    }
    effect(() => {
      const luz = this.oppBadge.luzCount();
      const gas = this.oppBadge.gasCount();
      this.setCssCount('--opp-count-luz', luz);
      this.setCssCount('--opp-count-gas', gas);
      this.setCssCount('--opp-count',     luz + gas);
    });
    // Tour guiado: sus pasos señalan ítems del menú, así que lo despliega mientras dura
    // y al terminar lo deja como estaba. Solo depende de tour.active().
    let wasActive = false;
    let modeBeforeTour: MenuMode = 'expanded';
    effect(() => {
      const active = this.tour.active();
      untracked(() => {
        if (active && !wasActive) { modeBeforeTour = this.menuMode(); this.menuMode.set('expanded'); }
        else if (!active && wasActive) this.menuMode.set(modeBeforeTour);
        wasActive = active;
      });
    });
    // El Inicio muestra el mismo logo (tenant o marca blanca) que resuelve el layout.
    effect(() => this.nav.logoSrc.set(this.brandTheme.loading() ? null : this.logoSrc()));
    afterNextRender(() => this.tourController.maybeAutoStart());
    // En cada render (no solo el primero): si la cabecera se vuelve a pintar (recarga en
    // caliente, cambio de marca…) el selector de tema vuelve a su sitio en vez de desaparecer.
    afterEveryRender({ write: () => { this.moveThemeSwitch(); this.moveScopePicker(); this.moveQuickAdd(); this.moveMenuExtras(); this.moveMenuModes(); this.syncCompactTitles(); } });
  }

  /** En modo compacto los textos del menú no se ven: cada entrada lleva su nombre como tooltip. */
  private syncCompactTitles(): void {
    const compact = this.menuMode() === 'compact';
    document.querySelectorAll<HTMLElement>('#app-menu lib-sidebar-section lib-sidebar-item > button').forEach(btn => {
      const text = btn.querySelector(':scope > div > span')?.textContent?.trim() ?? '';
      if (compact && text) btn.title = text;
      else btn.removeAttribute('title');
    });
  }

  /** La cabecera es de un paquete sin hueco para contenido propio: el selector de tema se
   *  inserta al principio de su grupo derecho (antes de "Alta Rápida" y del menú de usuario).
   *  Angular sigue gestionando el botón (bindings y click) aunque cambie de padre. */
  private moveThemeSwitch(): void {
    const sw = this.themeSwitch()?.nativeElement;
    // Si una versión nueva del paquete cambia su estructura, el selector queda en la barra
    // de "Menú" en vez de desaparecer.
    const group = document.querySelector('lib-apolo-header header > div > div.shrink-0') ?? this.themeFallback()?.nativeElement;
    if (!sw || !group) return;
    if (sw.parentElement !== group) group.insertBefore(sw, group.firstChild);
    sw.classList.add('is-placed');
  }

  /** El filtro por colaborador va justo antes del selector de tema (mismo grupo derecho). */
  private moveScopePicker(): void {
    const el = this.scopePicker()?.nativeElement;
    const group = document.querySelector('lib-apolo-header header > div > div.shrink-0');
    if (!el || !group || el.parentElement === group) return;
    group.insertBefore(el, group.firstChild);
    el.classList.add('is-placed');
  }

  /** "Alta rápida" va justo antes del selector de tema: [Colaborador] [Alta rápida] | tema · usuario. */
  /** Coloca los bloques nuevos del menú: arriba bajo el logo y abajo encima de «Cerrar sesión». */
  private moveMenuExtras(): void {
    const host = this.menuExtras()?.host.nativeElement as HTMLElement | undefined;
    const aside = document.querySelector('#app-menu aside');
    if (!host || !aside) return;
    const top = host.querySelector('.mx-top') ?? aside.querySelector(':scope > .mx-top');
    const bottom = host.querySelector('.mx-bottom') ?? aside.querySelector(':scope > .mx-bottom');
    const logo = aside.querySelector(':scope > a');
    const out = aside.querySelector(':scope > button');
    if (top && logo && top.previousElementSibling !== logo) logo.after(top);
    if (bottom && out && bottom.nextElementSibling !== out) out.before(bottom);
  }

  private moveQuickAdd(): void {
    const el = this.quickAddEl()?.nativeElement;
    const sw = this.themeSwitch()?.nativeElement;
    const group = document.querySelector('lib-apolo-header header > div > div.shrink-0');
    if (!el || !group || (el.parentElement === group && group.lastElementChild === el)) return;
    // Va al final de la cabecera, en el sitio del antiguo botón de la cuenta (la cuenta sigue en el menú lateral).
    void sw; group.appendChild(el);
    el.classList.add('is-placed');
  }

  /** Los modos del menú van al principio del grupo izquierdo de la cabecera (antes de la bienvenida).
   *  Si el paquete cambia su estructura, se quedan en la barra de migas. */
  private moveMenuModes(): void {
    const el = this.menuModesEl()?.nativeElement;
    const group = document.querySelector('lib-apolo-header header > div > div:first-child');
    if (!el || !group) return;
    if (el.parentElement !== group) {
      group.insertBefore(el, group.firstChild);
      el.classList.add('is-placed');
    }
    if (!this.menuModesPlaced()) this.menuModesPlaced.set(true);
  }

  /** Botón "Menú" (móvil): abre el drawer del paquete. */
  toggleMenu(): void {
    this.mobileOpen.update(v => !v);
  }

  setMenuMode(mode: MenuMode): void {
    if (this.tour.active()) return;
    this.menuMode.set(mode);
    writeMenuMode(mode);
  }

  /** En compacto los submenús (Oportunidades, Cuenta) no caben: abrir uno despliega el menú. */
  onMenuClick(event: MouseEvent): void {
    if (this.menuMode() !== 'compact') return;
    const item = (event.target as HTMLElement).closest('lib-sidebar-section lib-sidebar-item');
    if (item && !item.closest('a')) this.setMenuMode('expanded');
  }

  /** Logo del menú: en compacto, el isotipo (el logotipo completo no cabe en la columna estrecha). */
  readonly sidebarLogo = computed(() => {
    if (this.menuMode() !== 'compact' || this.brandTheme.loading() || this.brandTheme.logoUrl() || !this.isApolo) return this.logoSrc();
    return this.theme.isDark() ? '/apolo/isotipo_blanco.svg' : '/apolo/Isotipo_Oscuro.svg';
  });

  readonly tourActive = computed(() => this.tour.active());

  onMenuItemSelected(item: UserMenuItem): void {
    this.tourController.onMenuItemSelected(item);
  }

  private setCssCount(name: string, value: number): void {
    if (value > 0) document.documentElement.style.setProperty(name, `"${COUNT_FMT.format(value)}"`);
    else document.documentElement.style.removeProperty(name);
  }

  // Mientras se resuelve si el colaborador tiene marca blanca asignada, se
  // muestra un SVG vacío en vez del logo del tenant — evita el flash del
  // logo de Apolo para colaboradores de marca blanca.
  readonly logoSrc = computed(() => {
    if (this.brandTheme.loading()) return TRANSPARENT_LOGO_PLACEHOLDER;
    const tenantLogo = this.theme.isDark() ? environment.logoUrl : (environment.logoOnLightUrl ?? environment.logoUrl);
    return this.brandTheme.logoUrl() ?? tenantLogo;
  });

  readonly userMenuIcon = {
    type: 'apolo' as const,
    icon: UserIcon,
    className: 'text-muted-foreground',
    size: 20,
  };

  readonly childIcon: UiIconSource = {
    type: 'apolo',
    icon: CircleIcon,
    size: 20,
  };

  readonly expandIcon: UiIconSource = {
    type: 'apolo',
    icon: chevronRightIcon,
    size: 16,
  };

  readonly collapseIcon: UiIconSource = {
    type: 'apolo',
    icon: chevronDownIcon,
    size: 16,
  };

  readonly sections = this.nav.sections;

  /** En Inicio la banda ya da la bienvenida: la cabecera no la repite. */
  readonly welcome = computed<HeaderWelcomeContent>(() =>
    (this.currentUrl() ?? '').split(/[?#]/)[0] === HOME_URL ? { title: '' } : WELCOME);

  // Lleva al selector de tipo (Luz/Gas) — ver fast-discharge/pages/select-type.
  readonly quickAction = computed<HeaderActionLink | null>(() =>
    this.brandModules.isEnabled('quickAction') ? {
      label: 'Alta Rápida',
      type: 'internal',
      url: '/dashboard/fast-discharge/select-type',
      icon: { type: 'apolo', icon: StarIcon, className: 'text-current', size: 14, strokeWidth: 0.2 },
    } : null
  );

  readonly menuItems = computed<UserMenuItem[]>(() => {
    const items: UserMenuItem[] = [];

    const userId       = this.refreshTokenService.getUserIdFromToken();
    const isSubUser    = !!this.refreshTokenService.getParentUserIdFromToken();

    if (this.brandModules.isEnabled('userDetail') && userId && !isSubUser) {
      items.push({
        id: 'profile',
        label: 'Mi Perfil',
        icon: { type: 'apolo', icon: UserIcon, size: 20 },
        type: 'internal',
        url: `/dashboard/settings/users/${userId}`,
      });
    }


    // Colaborador/Referenciador ven "Mis autofacturas" aquí arriba (no tienen
    // el lateral del Master). El Master las gestiona desde el menú lateral.
    if (this.accessFn(['autofacturas:view']) && !getUserRoles(this.auth.currentUser()).includes('Master')) {
      items.push({
        id: 'autofacturas',
        label: 'Mis autofacturas',
        icon: { type: 'apolo', icon: ListIcon, size: 20 },
        type: 'internal',
        url: '/dashboard/autofacturas',
      });
    }

    items.push({
      id: TOUR_MENU_ITEM_ID,
      label: 'Ver tour guiado',
      icon: { type: 'apolo', icon: CompassIcon, size: 20 },
      type: 'action',
    });

    items.push({
      id: 'logout',
      label: 'Cerrar sesión',
      icon: { type: 'apolo', icon: LogoutIcon, className: 'text-red-600', size: 20 },
      type: 'action',
      danger: true,
    });

    return items;
  });

  readonly logoutSidebarIcon: UiIconSource = {
    type: 'apolo',
    icon: LogoutIcon,
    className: 'text-red-500',
    size: 22,
  };

  readonly accessFn = this.nav.accessFn;

  async onLogout() {
    this.loggingOut.set(true);
    // En una vista "Ver como" se cierra la vista y se hace el logout de la cuenta del Master.
    await this.viewAs.leaveForLogout();

    const userId       = this.refreshTokenService.getUserIdFromToken();
    const refreshToken = this.refreshTokenService.getRefreshToken();

    const finish = () => {
      this.refreshTokenService.clear();
      clearMasterTokenCopy();
      this.auth.signOut();
    };

    if (userId && refreshToken) {
      this.http
        .post(`${environment.apiUrl}/auth/logout`, { userId, refreshToken })
        .subscribe({ next: finish, error: finish });
    } else {
      finish();
    }
  }
}

type MenuMode = 'expanded' | 'compact' | 'hidden';
const MENU_PREF_KEY = 'apolo-menu-mode';

/** Modo del menú lateral en escritorio: completo salvo que el usuario eligiera otro. */
function readMenuMode(): MenuMode {
  try {
    const v = globalThis.localStorage?.getItem(MENU_PREF_KEY);
    return v === 'compact' || v === 'hidden' ? v : 'expanded';
  } catch { return 'expanded'; }
}

function writeMenuMode(mode: MenuMode): void {
  try { globalThis.localStorage?.setItem(MENU_PREF_KEY, mode); } catch { /* almacenamiento no disponible */ }
}
