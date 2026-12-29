import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { AuthService } from '@apolo-energies/auth';
import { NavChildItem } from '../nav.types';
import { getUserRoles } from '../../core/helpers/auth.utils';
import { RefreshTokenService } from '../../core/services/refresh-token.service';
import { BrandModulesService } from '../../core/services/brand-modules.service';
import { CollaboratorScopeService } from '../../core/services/collaborator-scope.service';
import { ViewAsService } from '../../core/services/view-as.service';
import { NavSectionsService, NavTool } from '../nav-sections.service';
import { HOME_URL } from '../layout.helpers';
import { NAV_GLYPHS } from './nav-glyphs';
import { PopoverDirective } from '../../shared/ui/popover/popover';

/** Dónde va cada herramienta en el diseño nuevo. */
type Place = 'main' | 'account' | 'admin' | 'hidden';

interface Look { label: string; icon: string; place: Place; order: number; match: string[] }

/**
 * Presentación de cada herramienta (por la ruta). Las reglas de quién ve qué siguen en
 * buildSidebarSections (layout.helpers.ts): aquí solo se decide el nombre, el icono y el sitio.
 * - Alta rápida va en la barra superior.
 * - «Analítica» (Resumen y Oportunidades) está oculta del menú en el diseño nuevo; sus páginas siguen.
 */
const LOOKS: { prefix: string[]; look: Look }[] = [
  { prefix: [HOME_URL],                                         look: { label: 'Panel de control', icon: 'panel',       place: 'main',   order: 1, match: [HOME_URL] } },
  { prefix: ['/dashboard/contratos'],                           look: { label: 'Contratos',        icon: 'contratos',   place: 'main',   order: 2, match: ['/dashboard/contratos'] } },
  { prefix: ['/dashboard/comparador', '/dashboard/comparator'], look: { label: 'Comparador',       icon: 'comparador',  place: 'main',   order: 3, match: ['/dashboard/comparador', '/dashboard/comparator'] } },
  { prefix: ['/dashboard/consulta-sips', '/dashboard/sips'],    look: { label: 'Consulta SIPS',    icon: 'sips',        place: 'main',   order: 4, match: ['/dashboard/consulta-sips', '/dashboard/sips'] } },
  { prefix: ['/dashboard/support'],                             look: { label: 'Soporte',          icon: 'soporte',     place: 'main',   order: 5, match: ['/dashboard/support'] } },
  { prefix: ['/dashboard/markets'],                             look: { label: 'Mercado',          icon: 'mercado',     place: 'main',   order: 6, match: ['/dashboard/markets'] } },
  { prefix: ['/dashboard/autofacturas'],                        look: { label: 'Facturación',      icon: 'facturacion', place: 'main',   order: 7, match: ['/dashboard/autofacturas'] } },
  { prefix: ['/dashboard/collaborator-', '/dashboard/templates'], look: { label: 'Alta colaboradores', icon: 'altas',   place: 'admin',  order: 8, match: ['/dashboard/collaborator-', '/dashboard/templates'] } },
  { prefix: ['/dashboard/resumen', '/dashboard/analytics'],     look: { label: 'Analítica',        icon: 'analitica',   place: 'hidden', order: 9, match: ['/dashboard/resumen', '/dashboard/analytics'] } },
  { prefix: ['/dashboard/fast-discharge'],                      look: { label: 'Alta rápida',      icon: 'docs',        place: 'hidden', order: 9, match: [] } },
  { prefix: ['/dashboard/settings'],                            look: { label: 'Cuenta',           icon: 'ajustes',     place: 'account', order: 9, match: ['/dashboard/settings'] } },
];

/** Nombres del diseño nuevo para los ajustes (mismas rutas). */
const CHILD_LABELS: Record<string, string> = {
  '/dashboard/tariffs': 'Producto y tarifas',
  '/dashboard/settings/commission': 'Comisiones',
  '/dashboard/brands': 'Marcas blancas',
};

export interface NavEntry { key: string; label: string; icon: string; url: string; match: string[]; children: { label: string; url: string }[]; badge: boolean }

/** Prefijo de ruta (vale para '/dashboard/collaborator-' y para '/dashboard/sips' → sips-gas). */
const startsAny = (u: string, list: string[]) => list.some(p => u.startsWith(p));

/**
 * Menú lateral del portal (diseño «noche»): logo, selector de cartera («ver como colaborador»),
 * herramientas con la opción activa en píldora gris, novedades y la tarjeta del usuario con la
 * cuenta y la administración. Siempre negro, también en el tema blanco.
 */
/**
 * El payload del JWT se decodifica con atob (bytes como latin1): los acentos llegan partidos
 * («GonzÃ¡lez»). Se reinterpretan los bytes como UTF-8; si el texto no lo era, se deja igual.
 */
function utf8FromLatin1(s: string): string {
  if (/[^\x00-\xff]/.test(s)) return s;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(s, c => c.charCodeAt(0))); } catch { return s; }
}

@Component({
  selector: 'app-side-nav',
  imports: [RouterLink, PopoverDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './side-nav.css',
  template: `
    <aside class="nv" aria-label="Menú principal">
      <div class="nv-top">
        <a routerLink="/dashboard/inicio" class="nv-brand" aria-label="Ir al Panel de control">
          @if (logo(); as l) {
            <img [src]="l.src" [alt]="orgName()" />
          } @else {
            <span class="nv-brand__txt">{{ orgName() }}</span>
          }
        </a>
      </div>

      <div class="nv-org-wrap" [appPopover]="orgOpen()" (dismiss)="orgOpen.set(false)">
        @if (canView()) {
          <button type="button" class="nv-org" (click)="openOrg($event)" [attr.aria-expanded]="orgOpen()" aria-controls="nv-org-menu"
                  [attr.aria-label]="viewing() ? 'Viendo como ' + viewing()!.name + '. Cambiar de cartera' : 'Cartera: ' + orgName() + '. Ver como un colaborador'"
                  [attr.title]="viewing() ? 'Viendo la cartera de ' + viewing()!.name : orgName()">
            @if (viewing(); as v) {
              <i class="nv-ini is-view" aria-hidden="true">{{ ini(v.name) }}</i>
            } @else {
              <i class="nv-ini" aria-hidden="true">{{ ini(orgName()) }}</i>
            }
            <span class="nv-org__t">{{ viewing()?.name ?? orgName() }}</span>
            <svg class="nv-updown" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 9 4-4 4 4M8 15l4 4 4-4"/></svg>
          </button>
          @if (orgOpen()) {
            <div id="nv-org-menu" class="nv-menu nv-menu--org" role="group" aria-label="Cartera" [style.top.px]="orgPos().top" [style.left.px]="orgPos().left">
              <p class="nv-menu__h">Cartera</p>
              <button type="button" class="nv-opt" (click)="scope.select(null); orgOpen.set(false)" [disabled]="viewAs.busy()">
                <i class="nv-ini" aria-hidden="true">{{ ini(orgName()) }}</i>
                <span><b>{{ orgName() }}</b><small>Todos los colaboradores</small></span>
                @if (!viewing()) { <svg class="nv-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg> }
              </button>
              @if (viewing(); as v) {
                <!-- La cartera que ya se está viendo: informativa, no es una acción. -->
                <div class="nv-opt" aria-current="true">
                  <i class="nv-ini is-view" aria-hidden="true">{{ ini(v.name) }}</i>
                  <span><b>{{ v.name }}</b><small>Colaborador</small></span>
                  <svg class="nv-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>
                </div>
              }
              <button type="button" class="nv-add" (click)="scope.openDialog(); orgOpen.set(false)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Ver como colaborador
              </button>
            </div>
          }
        } @else {
          <div class="nv-org is-static"><i class="nv-ini" aria-hidden="true">{{ ini(orgName()) }}</i><span class="nv-org__t">{{ orgName() }}</span></div>
        }
      </div>

      <nav class="nv-nav" aria-label="Herramientas">
        <p class="nv-label">General</p>
        <ul>
          @for (it of main(); track it.key) {
            <li>
              @if (it.children.length > 1) {
                <button type="button" class="nv-item" [class.is-on]="on(it)" [attr.aria-expanded]="open() === it.key" [attr.aria-controls]="'nv-sub-' + it.key" (click)="toggle(it.key)">
                  <svg viewBox="0 0 24 24" [innerHTML]="glyph(it.icon)" aria-hidden="true"></svg><span>{{ it.label }}</span>
                  @if (it.badge && oppCount() && open() !== it.key) { <em class="nv-badge" [attr.aria-label]="oppCount() + ' pendientes'">{{ oppLabel() }}</em> }
                  <svg class="nv-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
                </button>
                @if (open() === it.key) {
                  <div class="nv-sub" [id]="'nv-sub-' + it.key">
                    @for (c of it.children; track c.url) {
                      <a [routerLink]="c.url" [class.is-on]="here(c.url)" [attr.aria-current]="here(c.url) ? 'page' : null">{{ c.label }}</a>
                    }
                  </div>
                }
              } @else {
                <a class="nv-item" [routerLink]="it.url" [class.is-on]="on(it)" [attr.aria-current]="on(it) ? 'page' : null">
                  <svg viewBox="0 0 24 24" [innerHTML]="glyph(it.icon)" aria-hidden="true"></svg><span>{{ it.label }}</span>
                </a>
              }
            </li>
          }
        </ul>
      </nav>

      @if (supportUrl(); as s) {
        <div class="nv-news">
          <p class="nv-news__k">Novedades</p>
          <p class="nv-news__t">Qué hay de nuevo</p>
          <p class="nv-news__d">Últimas mejoras y cambios del portal.</p>
          <a [routerLink]="s">Ver más</a>
        </div>
      } @else {
        <div class="nv-spacer"></div>
      }

      <div class="nv-user-wrap" [appPopover]="userOpen()" (dismiss)="userOpen.set(false)">
        <button type="button" class="nv-user" (click)="userOpen.set(!userOpen())" [attr.aria-expanded]="userOpen()" aria-controls="nv-user-menu" aria-label="Opciones de la cuenta">
          <span class="nv-ava" aria-hidden="true">{{ initials }}</span>
          <span class="nv-user__t"><b>{{ name || 'Mi cuenta' }}</b><small>{{ email || role }}</small></span>
          <svg class="nv-updown" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 9 4-4 4 4M8 15l4 4 4-4"/></svg>
        </button>
        @if (userOpen()) {
          <div id="nv-user-menu" class="ap-menu ap-menu--up">
            @if (account().length) {
              <p class="ap-menu__h">Cuenta</p>
              @for (c of account(); track c.url) {
                <a [routerLink]="c.url" [class.is-on]="here(c.url)" (click)="userOpen.set(false)">{{ c.label }}</a>
              }
              <hr />
            }
            @if (admin().length) {
              <p class="ap-menu__h">Administrador</p>
              @for (g of admin(); track g.key) {
                <p class="ap-menu__g">{{ g.label }}</p>
                @for (c of g.children; track c.url) {
                  <a class="is-sub" [routerLink]="c.url" [class.is-on]="here(c.url)" (click)="userOpen.set(false)">{{ c.label }}</a>
                }
              }
              <hr />
            }
            <button type="button" (click)="userOpen.set(false); tour.emit()">Ver tour guiado</button>
            <button type="button" class="is-out" (click)="userOpen.set(false); logout.emit()">Cerrar sesión</button>
          </div>
        }
      </div>
    </aside>
  `,
})
export class SideNavComponent {
  readonly currentUrl = input<string | null>(null);
  /** Logo de la marca blanca (null = el del tenant). */
  readonly brandLogo = input<string | null>(null);
  /** Logo del tenant para fondo oscuro. */
  readonly tenantLogo = input<string | null>(null);
  /** Mientras se resuelve la marca no se pinta ningún logo (evita el destello del de Apolo). */
  readonly logoLoading = input(false);
  /** Oportunidades pendientes (luz + gas). */
  readonly oppCount = input(0);
  readonly logout = output<void>();
  readonly tour = output<void>();

  private readonly san = inject(DomSanitizer);
  private readonly tokens = inject(RefreshTokenService);
  private readonly auth = inject(AuthService);
  private readonly nav = inject(NavSectionsService);
  private readonly brand = inject(BrandModulesService);
  readonly scope = inject(CollaboratorScopeService);
  readonly viewAs = inject(ViewAsService);
  private readonly glyphs = new Map<string, SafeHtml>();

  readonly open = signal<string | null>(null);
  readonly userOpen = signal(false);
  readonly orgOpen = signal(false);
  /** El menú de cartera sale a la derecha del botón, por encima del contenido (como en el prototipo). */
  readonly orgPos = signal({ top: 0, left: 0 });
  openOrg(e: MouseEvent): void {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    // En el cajón del móvil no cabe a la derecha: entonces sale debajo del botón.
    const fits = r.right + 8 + 240 <= window.innerWidth;
    this.orgPos.set(fits ? { top: r.top, left: r.right + 8 } : { top: r.bottom + 6, left: r.left });
    this.orgOpen.set(!this.orgOpen());
  }

  readonly viewing = this.scope.current;
  /** «Ver como colaborador»: herramienta del Master; dentro de la vista se sigue mostrando para volver. */
  readonly canView = computed(() => this.viewAs.active() || getUserRoles(this.auth.currentUser()).includes('Master'));
  readonly orgName = computed(() => this.brand.config()?.name ?? 'Apolo Energies');

  readonly logo = computed(() => {
    if (this.logoLoading()) return null;
    const b = this.brandLogo();
    // La imagen 'logo' de la marca ya es la de fondo oscuro (la misma que el login): va tal cual.
    // Pintarla de blanco con un filtro convierte en un rectángulo blanco los logos con fondo propio.
    if (b) return { src: b };
    const t = this.tenantLogo();
    return t ? { src: t } : null;
  });

  private readonly entries = computed(() => this.nav.tools().map(t => this.toEntry(t)).filter((e): e is NavEntry & { place: Place; order: number } => !!e));
  readonly main = computed(() => this.entries().filter(e => e.place === 'main').sort((a, b) => a.order - b.order));
  readonly admin = computed(() => this.entries().filter(e => e.place === 'admin'));
  readonly account = computed(() => this.entries().filter(e => e.place === 'account').flatMap(e => e.children));
  readonly supportUrl = computed(() => this.main().some(e => e.url === '/dashboard/support') ? '/dashboard/support' : null);
  readonly oppLabel = computed(() => new Intl.NumberFormat('es-ES').format(this.oppCount()));

  private readonly payload = this.tokens.decodePayload() ?? {};
  readonly name = (() => {
    const n = utf8FromLatin1(String(this.payload['fullName'] ?? '').trim());
    return n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  })();
  readonly email = String(this.payload['email'] ?? this.payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress'] ?? '');
  readonly role = String(this.payload['role'] ?? this.payload['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] ?? 'Colaborador');
  readonly initials = (this.name || 'A').split(' ').map(w => w.charAt(0)).join('').slice(0, 2);

  constructor() {
    // Abre el grupo de la página actual.
    effect(() => {
      const u = this.currentUrl() ?? '';
      const g = this.main().find(e => e.children.length > 1 && startsAny(u, e.match));
      if (g) this.open.set(g.key);
    });
  }

  private toEntry(t: NavTool): (NavEntry & { place: Place; order: number }) | null {
    const urls = [t.url, ...t.children.map(c => c.url ?? '')];
    const hit = LOOKS.find(l => urls.some(u => startsAny(u, l.prefix)));
    const look: Look = hit?.look ?? { label: t.item.title, icon: 'docs', place: 'main', order: 50, match: [t.url] };
    if (look.place === 'hidden') return null;
    const children = t.children.map((c: NavChildItem) => ({ label: CHILD_LABELS[c.url ?? ''] ?? c.title, url: c.url ?? '' })).filter(c => c.url);
    return {
      key: look.label, label: look.label, icon: look.icon, url: t.url, place: look.place, order: look.order,
      match: [...look.match, ...children.map(c => c.url)], children, badge: t.item.title === 'Oportunidades',
    };
  }

  glyph(k: string): SafeHtml {
    let s = this.glyphs.get(k);
    // NAV_GLYPHS son constantes del propio código (no datos del usuario).
    if (!s) { s = this.san.bypassSecurityTrustHtml(NAV_GLYPHS[k] ?? NAV_GLYPHS['docs']); this.glyphs.set(k, s); }
    return s;
  }
  /** Iniciales de la cartera («Apolo Energies» → AE; un solo nombre → una letra), en lugar del punto de color del selector. */
  ini(name: string | null | undefined): string {
    return (name ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w.charAt(0)).join('').toLocaleUpperCase('es-ES') || '·';
  }
  here(url: string): boolean { const u = this.currentUrl() ?? ''; return u === url || u.startsWith(url + '/') || u.startsWith(url + '?'); }
  on(it: NavEntry): boolean { return startsAny(this.currentUrl() ?? '', it.match); }
  toggle(k: string): void { this.open.set(this.open() === k ? null : k); }
}
