import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, PLATFORM_ID, signal, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterOutlet, Router, NavigationEnd } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { AuthService } from '@apolo-energies/auth';
import { environment } from '../../environments/environment';
import { RefreshTokenService } from '../core/services/refresh-token.service';
import { OpportunityCountsStore } from '../core/services/opportunity-counts.store';
import { GlobalLoadingService } from '../core/services/global-loading.service';
import { BrandModulesService } from '../core/services/brand-modules.service';
import { BrandLoaderComponent } from '../shared/components/brand-loader/brand-loader.component';
import { CollaboratorScopeSelectorComponent } from '../shared/components/collaborator-scope-selector/collaborator-scope-selector';
import { ViewAsDockComponent } from './view-as-dock/view-as-dock';
import { ViewAsService, clearMasterTokenCopy } from '../core/services/view-as.service';
import { MessageService } from 'primeng/api';
import { NavSectionsService } from './nav-sections.service';
import { buildCrumbs } from './breadcrumbs';
import { ThemeService } from '../core/services/theme.service';
import { OpportunitiesBadgeController } from './opportunities-badge.controller';
import { BrandThemeController } from './brand-theme.controller';
import { OnboardingTourService } from '../shared/components/onboarding-tour/onboarding-tour.service';
import { OnboardingTourController } from './onboarding-tour.controller';
import { SideNavComponent } from './side-nav/side-nav';
import { TopBarComponent } from './top-bar/top-bar';

const QUICK_URL = '/dashboard/fast-discharge/data';

/**
 * Marco del portal autenticado (diseño «noche»): menú lateral propio (app-side-nav), barra
 * superior (app-top-bar) y el contenido. En móvil el menú va en un cajón (<dialog>).
 * El tema blanco/negro lo gobierna ThemeService; aquí solo se marca en <body>.
 */
@Component({
  selector: 'app-layout',
  imports: [RouterOutlet, BrandLoaderComponent, CollaboratorScopeSelectorComponent, SideNavComponent, TopBarComponent, ViewAsDockComponent],
  templateUrl: './layout.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Layout {
  private auth = inject(AuthService);
  private router = inject(Router);
  private http = inject(HttpClient);
  private refreshTokenService = inject(RefreshTokenService);
  private countsStore = inject(OpportunityCountsStore);
  private brandModules = inject(BrandModulesService);
  private platformId = inject(PLATFORM_ID);
  private destroyRef = inject(DestroyRef);
  private tour = inject(OnboardingTourService);
  private nav = inject(NavSectionsService);
  private readonly messages = inject(MessageService);
  readonly globalLoading = inject(GlobalLoadingService);
  readonly theme = inject(ThemeService);
  readonly viewAs = inject(ViewAsService);

  readonly isApolo = environment.features.userDetail;

  /** Escudo de los loaders según el tema: negro sobre blanco, blanco sobre negro. */
  readonly loaderLogoUrl = computed(() => this.theme.isDark() ? '/apolo/isotipo_blanco.svg' : '/apolo/Isotipo_Oscuro.svg');

  readonly currentUrl = toSignal(this.router.events.pipe(map(() => this.router.url)), { initialValue: this.router.url });

  readonly loggingOut = signal(false);
  readonly drawerOpen = signal(false);
  private readonly drawer = viewChild<ElementRef<HTMLDialogElement>>('drawer');

  /** Migas de pan: se recalculan con la URL. */
  readonly crumbs = computed(() =>
    buildCrumbs(this.currentUrl(), this.refreshTokenService.getUserIdFromToken()?.toString() ?? null,
      environment.features.userDetail && this.brandModules.brandAllows('comparator')));

  /** Alta rápida en la barra superior (si la marca la tiene). */
  readonly quickUrl = computed(() => this.brandModules.isEnabled('quickAction') ? QUICK_URL : null);

  // Oportunidades pendientes (luz + gas) para el contador del menú.
  private readonly oppBadge = new OpportunitiesBadgeController({
    countsStore: this.countsStore,
    auth: this.auth,
    router: this.router,
    destroyRef: this.destroyRef,
  });
  readonly oppCount = computed(() => this.oppBadge.luzCount() + this.oppBadge.gasCount());

  // Marca blanca: logo, favicon y título de la pestaña.
  private readonly brandTheme = new BrandThemeController({ brandModules: this.brandModules });
  readonly brandLogo = this.brandTheme.logoUrl;
  readonly logoLoading = this.brandTheme.loading;
  /** El menú es negro también en el tema blanco: va el logo para fondo oscuro. */
  readonly tenantLogo = environment.logoUrl;

  private readonly tourController = new OnboardingTourController({
    tour: this.tour,
    refreshTokenService: this.refreshTokenService,
    hasQuickAction: () => !!this.quickUrl(),
    inViewAs: () => this.viewAs.active(),
  });
  readonly tourActive = computed(() => this.tour.active());

  constructor() {
    this.router.events
      .pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.closeDrawer());

    if (!isPlatformBrowser(this.platformId)) return;

    this.viewAs.watchExpiry();
    const notice = this.viewAs.takeNotice();
    if (notice) queueMicrotask(() => this.messages.add({ severity: 'info', summary: 'Ver como colaborador', detail: notice, life: 6000 }));

    // Tema del portal: clase en <body> para que modales, drawers y overlays (fuera del layout)
    // también la hereden. Se retiran al salir, así el login sigue como estaba.
    effect(() => {
      const dark = this.theme.isDark();
      document.body.classList.toggle('portal-dark', dark);
      document.body.classList.toggle('portal-light', !dark);
    });
    this.theme.portalActive.set(true);
    this.destroyRef.onDestroy(() => {
      document.body.classList.remove('portal-light', 'portal-dark', 'logo-invert');
      document.documentElement.classList.remove('portal-boot-light', 'portal-boot-dark');
      this.theme.portalActive.set(false);
    });

    this.brandTheme.load();
    if (environment.features.opportunities) this.oppBadge.refresh();
    afterNextRender(() => this.tourController.maybeAutoStart());
  }

  openDrawer(): void {
    this.drawerOpen.set(true);
    queueMicrotask(() => this.drawer()?.nativeElement.showModal());
  }

  closeDrawer(): void {
    const d = this.drawer()?.nativeElement;
    if (d?.open) d.close();
    this.drawerOpen.set(false);
  }

  /** Tocar el fondo cierra el cajón también donde `closedby` aún no existe. */
  onDrawerClick(e: MouseEvent): void {
    if (e.target === this.drawer()?.nativeElement) this.closeDrawer();
  }

  startTour(): void {
    this.tourController.start();
  }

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
