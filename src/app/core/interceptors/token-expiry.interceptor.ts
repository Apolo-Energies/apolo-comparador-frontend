import { inject } from '@angular/core';
import { HttpBackend, HttpClient, HttpInterceptorFn } from '@angular/common/http';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '@apolo-energies/auth';
import { RefreshTokenService } from '../../core/services/refresh-token.service';
import { ViewAsService, clearMasterTokenCopy } from '../../core/services/view-as.service';
import { environment } from '../../../environments/environment';

interface RefreshResponse {
  accessToken?:  string;
  access_token?: string;
  refreshToken?:  string;
  refresh_token?: string;
}

/**
 * En un 401:
 * 1. Intenta renovar con POST /auth/refresh (userId + refreshToken)
 * 2. Si tiene éxito: actualiza el token y reintenta la request original
 * 3. Si falla: limpia sesión y redirige al login
 *
 * X-Auth-Retry previene bucles: una request ya reintentada no vuelve a entrar al ciclo.
 * Usa HttpBackend directamente para evitar pasar de nuevo por el interceptor.
 */
export const tokenExpiryInterceptor: HttpInterceptorFn = (req, next) => {
  const auth                = inject(AuthService);
  const refreshTokenService = inject(RefreshTokenService);
  const httpBackend         = inject(HttpBackend);
  const viewAs              = inject(ViewAsService);

  // Endpoints públicos: sin token (uno caducado provocaría un 401) y un 401 nunca cierra sesión.
  // /contract-signing/ es la firma pública de contratos (autoriza el token del enlace, no la sesión).
  // /collaborator-invitations/ es la invitación pública de alta, incluidos …/submit y …/documents
  // (subir las correcciones pedidas en la revisión); la de /admin/ sí usa la sesión.
  const isPublicInvitation = req.url.includes('/collaborator-invitations/') && !req.url.includes('/admin/');
  if (req.url.includes('/public/') || req.url.includes('/contract-signing/') || isPublicInvitation) {
    return next(req.headers.has('Authorization') ? req.clone({ headers: req.headers.delete('Authorization') }) : req);
  }

  return next(req).pipe(
    catchError(error => {
      if (error.status !== 401)          return throwError(() => error);
      if (req.headers.has('X-Auth-Retry')) return throwError(() => error);

      // Vista "Ver como": su token no se renueva (el refresh token es del Master). Al caducar
      // se vuelve a la cuenta del Master en vez de cerrar sesión.
      if (viewAs.active()) {
        // Solo si el token de vista caducó de verdad; otro 401 lo trata la pantalla.
        if (viewAs.tokenExpired()) void viewAs.exit('expired');
        return throwError(() => error);
      }

      if (req.url.endsWith('/auth/refresh')) {
        signOutAndClear(auth, refreshTokenService);
        return throwError(() => error);
      }

      const refreshToken = refreshTokenService.getRefreshToken();
      const userId       = refreshTokenService.getUserIdFromToken();

      if (!refreshToken || !userId) {
        signOutAndClear(auth, refreshTokenService);
        return throwError(() => error);
      }

      const http = new HttpClient(httpBackend);

      return http
        .post<RefreshResponse>(`${environment.apiUrl}/auth/refresh`, { userId, refreshToken })
        .pipe(
          switchMap(response => {
            const newToken   = response.accessToken  ?? response.access_token  ?? '';
            const newRefresh = response.refreshToken ?? response.refresh_token ?? '';

            auth.token.set(newToken);
            saveAccessToken(newToken);
            if (newRefresh) refreshTokenService.save(newRefresh);

            const retryReq = req.clone({
              setHeaders: { Authorization: `Bearer ${newToken}`, 'X-Auth-Retry': '1' },
            });
            return next(retryReq);
          }),
          catchError(refreshError => {
            signOutAndClear(auth, refreshTokenService);
            return throwError(() => refreshError);
          }),
        );
    }),
  );
};

function saveAccessToken(token: string): void {
  if (environment.auth.tokenStorage === 'cookie') {
    const secure = environment.production ? '; Secure' : '';
    document.cookie = `${environment.auth.accessTokenKey}=${encodeURIComponent(token)}; path=/; SameSite=Strict${secure}`;
  } else {
    localStorage.setItem(environment.auth.accessTokenKey, token);
  }
}

function signOutAndClear(auth: AuthService, refreshTokenService: RefreshTokenService): void {
  refreshTokenService.clear();
  clearMasterTokenCopy();
  auth.signOut();
}
