import { APP_INITIALIZER, ApplicationConfig, LOCALE_ID, PLATFORM_ID, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { HostBrandService } from './core/services/host-brand.service';
import { ActivatedRouteSnapshot, provideRouter, withComponentInputBinding, withViewTransitions } from '@angular/router';

/** Ruta (sin query) de la página final de un snapshot, para saber si de verdad cambia de página. */
function pagePath(s: ActivatedRouteSnapshot): string {
  while (s.firstChild) s = s.firstChild;
  return s.pathFromRoot.flatMap(r => r.url.map(u => u.path)).join('/');
}
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { HttpBackend, HttpClient, provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { isPlatformBrowser, registerLocaleData } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import localeEs from '@angular/common/locales/es';

registerLocaleData(localeEs, 'es-ES');
import { authInterceptor, AuthService, provideAuth } from '@apolo-energies/auth';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import Aura from '@primeuix/themes/aura';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { authResponseInterceptor } from './core/interceptors/auth-response.interceptor';
import { tokenExpiryInterceptor } from './core/interceptors/token-expiry.interceptor';
import { RefreshTokenService } from './core/services/refresh-token.service';
import { ViewAsService } from './core/services/view-as.service';
import { viewAsReadOnlyInterceptor } from './core/interceptors/view-as-read-only.interceptor';

interface RefreshResponse {
  accessToken?:  string;
  access_token?: string;
  refreshToken?:  string;
  refresh_token?: string;
}

function isJwtExpired(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return Date.now() >= payload.exp * 1000;
  } catch {
    return true;
  }
}

function saveAccessToken(token: string): void {
  if (environment.auth.tokenStorage === 'cookie') {
    const secure = environment.production ? '; Secure' : '';
    document.cookie = `${environment.auth.accessTokenKey}=${encodeURIComponent(token)}; path=/; SameSite=Strict${secure}`;
  } else {
    localStorage.setItem(environment.auth.accessTokenKey, token);
  }
}

// Refresh al arrancar, solo si el token actual ya caducó; usa HttpBackend para esquivar el tokenExpiryInterceptor.
async function refreshSessionIfPossible(
  auth: AuthService,
  refreshTokenSvc: RefreshTokenService,
  httpBackend: HttpBackend,
  viewAs: ViewAsService,
): Promise<void> {
  const current = auth.token();
  if (!current || !isJwtExpired(current)) return;

  // Vista "Ver como" caducada: se vuelve al token del Master y, si también caducó, se renueva ese.
  if (viewAs.active() && viewAs.restoreMasterToken()) {
    sessionStorage.setItem('apolo-view-as-notice', 'La vista como colaborador ha caducado. Has vuelto a tu cuenta.');
    return refreshSessionIfPossible(auth, refreshTokenSvc, httpBackend, viewAs);
  }

  const refresh = refreshTokenSvc.getRefreshToken();
  const userId  = refreshTokenSvc.getUserIdFromToken();

  if (!refresh || !userId) {
    refreshTokenSvc.clear();
    auth.signOut();
    return;
  }

  try {
    const http = new HttpClient(httpBackend);
    const res  = await firstValueFrom(
      http.post<RefreshResponse>(`${environment.apiUrl}/auth/refresh`, { userId, refreshToken: refresh }),
    );
    const newToken   = res.accessToken  ?? res.access_token  ?? '';
    const newRefresh = res.refreshToken ?? res.refresh_token ?? '';
    if (newToken) {
      auth.token.set(newToken);
      saveAccessToken(newToken);
    }
    if (newRefresh) refreshTokenSvc.save(newRefresh);
  } catch (err) {
    // Solo cerramos sesión si el backend rechazó el refresh token; un error de red o 5xx
    // no debe tirar al usuario de una sesión que todavía podría ser válida.
    const status = (err as { status?: number })?.status;
    if (status === 401 || status === 403) {
      refreshTokenSvc.clear();
      auth.signOut();
    }
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: LOCALE_ID, useValue: 'es-ES' },
    provideRouter(routes, withComponentInputBinding(), withViewTransitions({
      skipInitialTransition: true,
      // Se anima al cambiar de página y al abrir o cerrar la ficha de un contrato (?ficha=);
      // los filtros (misma página, otra query) no.
      onViewTransitionCreated: ({ transition, from, to }) => {
        if (pagePath(from) === pagePath(to) && from.queryParamMap.get('ficha') === to.queryParamMap.get('ficha')) transition.skipTransition();
      },
    })),
    providePrimeNG({ theme: { preset: Aura, options: { darkModeSelector: '.dark' } } }),
    MessageService,
    provideClientHydration(withEventReplay()),
    provideHttpClient(
      withFetch(),
      withInterceptors([authResponseInterceptor, authInterceptor, tokenExpiryInterceptor, viewAsReadOnlyInterceptor]),
    ),
    provideAuth({
      signInPath: `${environment.apiUrl}/auth/login`,
      loginRedirect: '/',
      homeRedirect: '/dashboard/inicio',
      tokenStorage: environment.auth.tokenStorage,
      tokenCookieName: environment.auth.accessTokenKey,
    }),
    {
      provide: APP_INITIALIZER,
      useFactory: (
        auth:            AuthService,
        platformId:      object,
        refreshTokenSvc: RefreshTokenService,
        httpBackend:     HttpBackend,
        viewAs:          ViewAsService,
      ) => async () => {
        if (!isPlatformBrowser(platformId)) return;

        // El comparador público (iframe en la web) no usa sesión: si se intentara renovar una
        // sesión caducada, signOut() redirigiría al login dentro del iframe.
        // Lo mismo para las páginas públicas de alta y de firma de contratos: un signOut() sacaría
        // al firmante de la página que abrió desde el email.
        const publicPaths = ['/comparador-publico', '/alta-colaborador', '/firmar-contrato'];
        if (!publicPaths.some(p => window.location.pathname.startsWith(p))) {
          await refreshSessionIfPossible(auth, refreshTokenSvc, httpBackend, viewAs);
        }

        const env = environment as { faviconUrl?: string; appTitle?: string };
        if (env.faviconUrl) {
          const link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
          if (link) link.href = env.faviconUrl;
        }
        if (env.appTitle) {
          document.title = env.appTitle;
        }
      },
      deps: [AuthService, PLATFORM_ID, RefreshTokenService, HttpBackend, ViewAsService],
      multi: true,
    },
    // Marca del subdominio ({slug}.apoloenergies.es): se resuelve con la URL de entrada, antes de
    // cualquier redirección, y su configuración se pide ya sin bloquear el arranque (la usa el login).
    provideAppInitializer(() => {
      if (isPlatformBrowser(inject(PLATFORM_ID))) inject(HostBrandService).load().subscribe();
    }),
  ],
};
