import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpBackend, HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@apolo-energies/auth';
import { environment } from '../../../environments/environment';
import { RefreshTokenService } from './refresh-token.service';

/** Claims que añade el backend al token "Ver como" (ver ViewAsClaims en el backend). */
const CLAIM_SESSION    = 'view_as_sid';
const CLAIM_ACTOR_NAME = 'view_as_actor_name';

/** Copia del token del Master mientras se ve el portal como otro colaborador. */
const MASTER_TOKEN_KEY = `${environment.auth.accessTokenKey}_master`;
/** Aviso que se enseña tras recargar (p. ej. "la vista caducó"). */
const NOTICE_KEY = 'apolo-view-as-notice';

const HOME = '/dashboard/inicio';

export interface ViewAsTargetInfo {
  id:    string;
  name:  string;
  email: string;
}

interface StartViewAsResponse {
  access_token: string;
  expires_at:   string;
  target:       { id: string; fullName: string; email: string };
}

/**
 * "Ver como colaborador": un Master entra al portal con la identidad de un colaborador
 * (token emitido por POST /auth/view-as). Todo el portal, y cualquier módulo nuevo, muestra
 * solo sus datos sin filtros por pantalla, porque el backend lee el usuario del token.
 *
 * - Misma pestaña: el token del Master se guarda aparte y se restaura al salir.
 * - Solo lectura: el backend rechaza escrituras con 403 VIEW_AS_READ_ONLY.
 * - Caduca sola (sin refresh token): al caducar se vuelve a la cuenta del Master.
 *
 * Las peticiones propias van por HttpBackend con el token explícito: el authInterceptor
 * siempre pone el token "actual", y aquí a veces hace falta el del Master.
 */
@Injectable({ providedIn: 'root' })
export class ViewAsService {
  private readonly auth       = inject(AuthService);
  private readonly http       = new HttpClient(inject(HttpBackend));
  private readonly isBrowser  = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly refreshTokens = inject(RefreshTokenService);

  /** Petición en curso (entrar, cambiar o salir): la UI bloquea el selector mientras tanto. */
  readonly busy = signal(false);

  // Se decodifica aquí en UTF-8: el decodeToken de la librería usa atob a secas y rompe los
  // acentos de los nombres ("VÃctor" en vez de "Víctor").
  private readonly claims = computed(() => {
    const t = this.auth.token();
    return t ? payloadOf(t) : null;
  });

  readonly active = computed(() => !!this.claims()?.[CLAIM_SESSION]);

  readonly target = computed<ViewAsTargetInfo | null>(() => {
    const c = this.claims();
    if (!c?.[CLAIM_SESSION]) return null;
    return { id: String(c['sub'] ?? ''), name: String(c['fullName'] ?? c['email'] ?? ''), email: String(c['email'] ?? '') };
  });

  readonly actorName = computed(() => (this.claims()?.[CLAIM_ACTOR_NAME] as string | undefined) ?? null);

  /** Fin de la vista (claim exp del token). */
  readonly expiresAt = computed(() => {
    const exp = this.claims()?.['exp'];
    return this.active() && typeof exp === 'number' ? new Date(exp * 1000) : null;
  });

  private expiryTimer: ReturnType<typeof setTimeout> | null = null;
  private exiting = false;

  /** Programa la salida automática al caducar. Se llama una vez al montar el layout. */
  watchExpiry(): void {
    if (!this.isBrowser || this.expiryTimer) return;
    const at = this.expiresAt();
    if (!at) return;
    // setTimeout se desborda con más de ~24,8 días; la vista dura minutos, pero por si acaso.
    const ms = Math.min(Math.max(at.getTime() - Date.now(), 0), 2_147_000_000);
    this.expiryTimer = setTimeout(() => this.exit('expired'), ms);
  }

  /** Aviso pendiente tras recargar (y lo consume). */
  takeNotice(): string | null {
    if (!this.isBrowser) return null;
    const n = sessionStorage.getItem(NOTICE_KEY);
    if (n) sessionStorage.removeItem(NOTICE_KEY);
    return n;
  }

  /** Token del Master (el propio si no está en una vista). Sirve para pedir datos "como Master". */
  masterToken(): string | null {
    return this.active() ? readCookie(MASTER_TOKEN_KEY) : this.auth.token();
  }

  /**
   * Entra (o cambia) a ver el portal como `targetId`. Recarga la app en Inicio con el token
   * del colaborador para que ninguna pantalla conserve datos del Master.
   */
  async enter(targetId: string): Promise<void> {
    if (!this.isBrowser || this.busy()) return;
    this.busy.set(true);
    try {
      const master = await this.freshMasterToken();
      const res = await firstValueFrom(this.http.post<StartViewAsResponse>(
        `${environment.apiUrl}/auth/view-as`, { targetUserId: targetId },
        { headers: bearer(master) }));

      // La vista anterior se cierra solo cuando la nueva ya está abierta: si la nueva falla,
      // se sigue en la anterior y su registro de auditoría sigue abierto.
      if (this.active()) await this.endSession();
      writeCookie(MASTER_TOKEN_KEY, master);
      writeCookie(environment.auth.accessTokenKey, res.access_token);
      window.location.assign(HOME);
    } catch (err) {
      this.busy.set(false);
      throw err;
    }
  }

  /**
   * Token del Master listo para usar: si el guardado caducó (dura horas, la vista se puede
   * cambiar más tarde), se renueva con su refresh token, igual que hace el interceptor.
   */
  async freshMasterToken(): Promise<string> {
    const master = this.masterToken();
    if (!master) throw { status: 401 };
    if (!isExpired(master)) return master;

    const refreshToken = this.refreshTokens.getRefreshToken();
    const userId = payloadOf(master)?.['sub'];
    if (!refreshToken || !userId) throw { status: 401 };
    const res = await firstValueFrom(this.http.post<{ accessToken?: string; access_token?: string; refreshToken?: string; refresh_token?: string }>(
      `${environment.apiUrl}/auth/refresh`, { userId, refreshToken }));
    const token = res.accessToken ?? res.access_token;
    if (!token) throw { status: 401 };
    const newRefresh = res.refreshToken ?? res.refresh_token;
    if (newRefresh) this.refreshTokens.save(newRefresh);
    if (!this.active()) {
      // Fuera de la vista el token renovado es el de la sesión normal.
      writeCookie(environment.auth.accessTokenKey, token);
      this.auth.token.set(token);
    }
    return token;
  }

  /** ¿El token de esta pestaña ya caducó? (un 401 por otra causa no debe sacar de la vista) */
  tokenExpired(): boolean {
    const t = this.auth.token();
    return !t || isExpired(t);
  }

  /** Vuelve a la cuenta del Master y recarga en Inicio. */
  async exit(reason: 'manual' | 'expired' = 'manual'): Promise<void> {
    // Varias peticiones pueden caducar a la vez: solo la primera sale.
    if (!this.isBrowser || !this.active() || this.exiting) return;
    this.exiting = true;
    this.busy.set(true);
    await this.endSession();
    if (!this.restoreMasterToken()) {
      // Otra pestaña ya salió de la vista (la copia del Master se borra al restaurar y las cookies son
      // compartidas): si el token guardado ya no es de vista, se recarga con él en vez de cerrar la sesión.
      // Pasa sobre todo al caducar la vista con varias pestañas abiertas (cada una tiene su temporizador).
      if (this.storedIsNormalSession()) {
        window.location.assign(HOME);
        return;
      }
      // Sin copia del token del Master no hay a dónde volver: se cierra la sesión (evita
      // recargar con el mismo token de vista y entrar en bucle).
      this.refreshTokens.clear();
      this.auth.signOut();
      return;
    }
    if (reason === 'expired') sessionStorage.setItem(NOTICE_KEY, 'La vista como colaborador ha caducado. Has vuelto a tu cuenta.');
    window.location.assign(HOME);
  }

  /**
   * Restaura el token del Master sin recargar (antes de renovar la sesión al arrancar o de
   * cerrar sesión). Devuelve false si no había vista activa.
   */
  restoreMasterToken(): boolean {
    if (!this.isBrowser) return false;
    const master = readCookie(MASTER_TOKEN_KEY);
    if (!master) return false;
    writeCookie(environment.auth.accessTokenKey, master);
    deleteCookie(MASTER_TOKEN_KEY);
    // restoreSession es privado en los tipos de @apolo-energies/auth, pero es el único que vuelve a
    // leer el token guardado y recarga usuario y permisos de golpe.
    (this.auth as unknown as { restoreSession(): void }).restoreSession();
    return true;
  }

  /**
   * ¿El token guardado (compartido entre pestañas) es de una sesión normal y no de vista? Aunque esté
   * caducado sirve: al recargar se renueva con el refresh token, y no hay bucle porque ya no es de vista.
   */
  private storedIsNormalSession(): boolean {
    const stored = readCookie(environment.auth.accessTokenKey);
    if (!stored) return false;
    return !payloadOf(stored)?.[CLAIM_SESSION];
  }

  /** Antes de cerrar sesión: cierra la vista y deja el token del Master para el logout normal. */
  async leaveForLogout(): Promise<void> {
    if (!this.active()) return;
    await this.endSession();
    this.restoreMasterToken();
  }

  /** Cierra la sesión en el backend (auditoría). Si falla, caduca sola: no bloquea la salida. */
  private async endSession(): Promise<void> {
    const token = this.auth.token();
    if (!token) return;
    try {
      await firstValueFrom(this.http.post(`${environment.apiUrl}/auth/view-as/end`, {}, { headers: bearer(token) }));
    } catch { /* best effort */ }
  }
}

/** Borra la copia del token del Master (al cerrar sesión desde cualquier pestaña). */
export function clearMasterTokenCopy(): void {
  if (typeof document === 'undefined') return;
  deleteCookie(MASTER_TOKEN_KEY);
}

function payloadOf(token: string): Record<string, unknown> | null {
  try {
    const bin = atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
  } catch {
    return null;
  }
}

function isExpired(token: string): boolean {
  const exp = payloadOf(token)?.['exp'];
  return typeof exp !== 'number' || Date.now() >= exp * 1000;
}

function bearer(token: string): HttpHeaders {
  return new HttpHeaders({ Authorization: `Bearer ${token}` });
}

// Mismo almacenamiento que el token normal (cookie de sesión o localStorage según el entorno).
function writeCookie(name: string, value: string): void {
  if (environment.auth.tokenStorage === 'cookie') {
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; SameSite=Strict${secure}`;
  } else {
    localStorage.setItem(name, value);
  }
}

function readCookie(name: string): string | null {
  if (environment.auth.tokenStorage !== 'cookie') return localStorage.getItem(name);
  const row = document.cookie.split('; ').find(r => r.startsWith(`${name}=`));
  return row ? decodeURIComponent(row.split('=').slice(1).join('=')) : null;
}

function deleteCookie(name: string): void {
  if (environment.auth.tokenStorage === 'cookie') document.cookie = `${name}=; path=/; Max-Age=0`;
  else localStorage.removeItem(name);
}
