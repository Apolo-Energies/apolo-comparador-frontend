import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BrandConfig } from '../models/brand.model';
import { BrandService } from './brand.service';

const ENV = environment as { production: boolean; brandRootDomain?: string };

/** Subdominios propios que nunca son de una marca (mismo criterio que el backend). */
const RESERVED = new Set([
  'www', 'api', 'app', 'admin', 'colaboradores', 'alta', 'comparador', 'control', 'panel', 'dashboard',
  'mail', 'webmail', 'smtp', 'imap', 'pop', 'ftp', 'autodiscover', 'autoconfig', 'cpanel', 'ns1', 'ns2',
  'dev', 'staging', 'test', 'demo', 'static', 'cdn', 'assets', 'status', 'help', 'soporte',
]);
const LABEL = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
const DEV_PARAM = 'marca';
const DEV_STORAGE_KEY = 'apolo_host_brand';

/** Slug de marca para un hostname {slug}.{raíz}, o null si no es un subdominio de marca. */
export function brandSlugFromHost(hostname: string, rootDomain: string | undefined): string | null {
  if (!rootDomain) return null;
  const host = hostname.toLowerCase();
  const suffix = `.${rootDomain.toLowerCase()}`;
  if (!host.endsWith(suffix)) return null;
  const label = host.slice(0, -suffix.length);
  return label.length <= 63 && LABEL.test(label) && !RESERVED.has(label) ? label : null;
}

/**
 * Marca del subdominio por el que se entra ({slug}.apoloenergies.es): el login muestra su logo,
 * favicon y nombre antes de iniciar sesión. Después, el panel aplica la marca del usuario como siempre.
 * En desarrollo (sin subdominios) se simula con ?marca={slug}, que dura lo que la pestaña.
 */
@Injectable({ providedIn: 'root' })
export class HostBrandService {
  private readonly brands = inject(BrandService);

  readonly slug = resolveSlug();
  readonly config = signal<BrandConfig | null>(null);

  private request$?: Observable<BrandConfig | null>;

  load(): Observable<BrandConfig | null> {
    if (!this.slug) return of(null);
    this.request$ ??= this.brands.getConfig(this.slug).pipe(
      map(config => (config?.isActive === false ? null : config)),
      catchError(() => of(null)),
      tap(config => this.config.set(config)),
      shareReplay(1),
    );
    return this.request$;
  }
}

function resolveSlug(): string | null {
  if (typeof window === 'undefined') return null;
  const fromHost = brandSlugFromHost(window.location.hostname, ENV.brandRootDomain);
  if (fromHost || ENV.production) return fromHost;

  try {
    const param = new URLSearchParams(window.location.search).get(DEV_PARAM);
    if (param !== null) {
      const slug = param.trim().toLowerCase();
      if (slug && LABEL.test(slug)) sessionStorage.setItem(DEV_STORAGE_KEY, slug);
      else sessionStorage.removeItem(DEV_STORAGE_KEY);
    }
    return sessionStorage.getItem(DEV_STORAGE_KEY);
  } catch {
    return null;
  }
}
