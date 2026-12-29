import { computed, inject, Injectable } from '@angular/core';
import { NavChildItem, NavMenuItem, NavSection } from './nav.types';
import { AuthService } from '@apolo-energies/auth';
import { getUserRoles } from '../core/helpers/auth.utils';
import { environment } from '../../environments/environment';
import { RefreshTokenService } from '../core/services/refresh-token.service';
import { BrandModulesService } from '../core/services/brand-modules.service';
import { buildSidebarSections, hasAccess } from './layout.helpers';

/** Herramienta visible para el usuario: un ítem del menú ya filtrado por acceso. */
export interface NavTool {
  section: string;
  item: NavMenuItem;
  /** Ruta principal: la del ítem o la de su primer hijo visible. */
  url: string;
  children: NavChildItem[];
}

/**
 * Fuente única de las herramientas del portal. El menú lateral y el Inicio leen de aquí,
 * así que no pueden divergir. Solo agrupa la lógica que ya existía en
 * Layout; las reglas de visibilidad siguen en buildSidebarSections/hasAccess.
 */
@Injectable({ providedIn: 'root' })
export class NavSectionsService {
  private readonly auth = inject(AuthService);
  private readonly refreshTokenService = inject(RefreshTokenService);
  private readonly brandModules = inject(BrandModulesService);

  readonly isApolo = environment.features.userDetail;

  private readonly roles = computed(() => getUserRoles(this.auth.currentUser()));

  readonly sections = computed<NavSection[]>(() => buildSidebarSections({
    roles: this.roles(),
    isApolo: this.isApolo,
    userId: this.refreshTokenService.getUserIdFromToken(),
    isSubUser: !!this.refreshTokenService.getParentUserIdFromToken(),
    // Lee el signal de módulos de la marca: se recalcula cuando termina de cargar.
    brandAllows: code => this.brandModules.brandAllows(code),
    isBrandOwner: this.brandModules.isBrandOwner(),
    hasBrand: this.brandModules.brandId() !== null,
    hasApiCredential: this.brandModules.hasApiCredential(),
    hasQuickAction: this.brandModules.isEnabled('quickAction'),
  }));

  /** Secciones filtradas por los roles del usuario, aplanadas por herramienta. */
  readonly tools = computed<NavTool[]>(() => {
    const roles = this.roles();
    const can = (a?: string[]) => hasAccess(a, roles);
    const out: NavTool[] = [];
    for (const s of this.sections()) {
      for (const item of s.items) {
        if (!can(item.access)) continue;
        const children = (item.children ?? []).filter(c => can(c.access));
        const url = item.url ?? children[0]?.url;
        if (!url) continue;
        out.push({ section: s.section, item, url, children });
      }
    }
    return out;
  });

  /** Rutas a las que el usuario tiene acceso por el menú (ítems e hijos). */
  private readonly urls = computed(() => new Set(this.tools().flatMap(t => [t.url, ...t.children.map(c => c.url)])));

  /** ¿El menú da acceso a esta ruta? Clave estable para mostrar accesos (no depende del texto del ítem). */
  allows(url: string): boolean { return this.urls().has(url); }
}
