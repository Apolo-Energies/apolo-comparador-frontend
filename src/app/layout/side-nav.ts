import { ChangeDetectionStrategy, Component, HostListener, computed, effect, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { AuthService } from '@apolo-energies/auth';
import { RefreshTokenService } from '../core/services/refresh-token.service';
import { CollaboratorScopeService } from '../core/services/collaborator-scope.service';
import { getUserRoles } from '../core/helpers/auth.utils';
import { BrandModulesService } from '../core/services/brand-modules.service';

interface NavItem { show?: boolean; key: string; label: string; icon: string; url?: string; match: string[]; children?: { label: string; url: string; badge?: boolean }[]; badge?: boolean }

/** Iconos lineales (viewBox 24, trazo 1,7), del mismo grosor que los del vídeo de referencia. */
const IC: Record<string, string> = {
  panel: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/>',
  contratos: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  analitica: '<path d="M4 20h16"/><path d="M7 16V11M12 16V6M17 16v-3"/>',
  comparador: '<path d="M4 9h10l-3-3M20 15H10l3 3"/>',
  sips: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/>',
  facturacion: '<path d="M6 4h12v16l-3-2-3 2-3-2-3 2z"/><path d="M9.5 9h5M9.5 13h5"/>',
  ayuda: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.4"/><path d="M12 17h.01"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8c.9 0 1.6.7 1.7 1.6l.1.8c.6.2 1.1.5 1.6.9l.7-.4c.8-.4 1.8-.2 2.3.6.5.8.2 1.8-.5 2.3l-.7.4c.1.6.1 1.2 0 1.8l.7.4c.7.5 1 1.5.5 2.3-.5.8-1.5 1-2.3.6l-.7-.4c-.5.4-1 .7-1.6.9l-.1.8c-.1.9-.8 1.6-1.7 1.6s-1.6-.7-1.7-1.6l-.1-.8a6 6 0 0 1-1.6-.9l-.7.4c-.8.4-1.8.2-2.3-.6-.5-.8-.2-1.8.5-2.3l.7-.4a6 6 0 0 1 0-1.8l-.7-.4c-.7-.5-1-1.5-.5-2.3.5-.8 1.5-1 2.3-.6l.7.4c.5-.4 1-.7 1.6-.9l.1-.8c.1-.9.8-1.6 1.7-1.6z"/>',
  mercado: '<path d="M4 17l5-5 4 4 7-8"/><path d="M15 8h5v5"/>',
  soporte: '<path d="M4.5 13a7.5 7.5 0 0 1 15 0"/><rect x="3.5" y="13" width="4" height="6" rx="1.5"/><rect x="16.5" y="13" width="4" height="6" rx="1.5"/>',
  tarifas: '<path d="M4 12.5V5a1 1 0 0 1 1-1h7.5l7.5 7.5-8.5 8.5z"/><circle cx="8.5" cy="8.5" r="1.3"/>',
  altas: '<circle cx="9.5" cy="8.5" r="3.5"/><path d="M3.5 19.5c.5-3.3 3-5 6-5s5.5 1.7 6 5M18.5 8v6M15.5 11h6"/>',
  marcas: '<path d="m12 4 8.5 4.5L12 13 3.5 8.5z"/><path d="m3.5 12.5 8.5 4.5 8.5-4.5"/>',
  productos: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
  docs: '<path d="M5 4.5h9a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h9"/>',
};

/**
 * Menú lateral (estilo del vídeo de referencia, 18-12-2026): logo y botón para plegar, selector de
 * cartera, sección «General» con píldora gris en la opción activa, tarjeta de novedades, ayuda y la
 * tarjeta del usuario abajo. Plegado queda en una columna de iconos.
 */
@Component({
  selector: 'app-side-nav',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="nv">
      <div class="nv-top">
        <a routerLink="/dashboard/inicio" class="nv-brand" aria-label="Ir al Panel de control">
          @if (marcaSinLogo(); as m) { <span class="nv-brand__txt">{{ m }}</span> }
          @else if (logoSrc()) { <img [src]="logoSrc()" alt="Apolo Energies" /> }
        </a>
      </div>

      <div class="nv-org-wrap">
        <button type="button" class="nv-org" [class.is-static]="!isMaster()" (click)="isMaster() && openOrg($event)" [attr.aria-expanded]="isMaster() ? orgOpen() : null" aria-haspopup="menu"
                [attr.title]="scope.selected() ? 'Viendo la cartera de ' + scope.selected()!.name : 'Apolo Energies'">
          <i class="nv-dot" aria-hidden="true"></i>
          <span class="nv-org__t">{{ scope.selected()?.name ?? brand.config()?.name ?? 'Apolo Energies' }}</span>
          @if (isMaster()) { <svg class="nv-updown" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 9 4-4 4 4M8 15l4 4 4-4"/></svg> }
        </button>
        @if (orgOpen()) {
          <div class="nv-menu nv-menu--org" role="menu" [style.top.px]="orgPos().top" [style.left.px]="orgPos().left">
            <p class="nv-menu__h">Cartera</p>
            <button type="button" role="menuitem" class="nv-opt" (click)="scope.select(null); orgOpen.set(false)">
              <i class="nv-dot" aria-hidden="true"></i>
              <span><b>Apolo Energies</b><small>Todos los colaboradores</small></span>
              @if (!scope.selected()) { <svg class="nv-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg> }
            </button>
            @if (scope.selected(); as s) {
              <button type="button" role="menuitem" class="nv-opt" (click)="orgOpen.set(false)">
                <i class="nv-ini" aria-hidden="true">{{ s.name.charAt(0) }}</i>
                <span><b>{{ s.name }}</b><small>Colaborador</small></span>
                <svg class="nv-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>
              </button>
            }
            <button type="button" role="menuitem" class="nv-add" (click)="scope.openDialog(); orgOpen.set(false)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Ver como colaborador
            </button>
          </div>
        }
      </div>

      <nav class="nv-nav" aria-label="Menú principal">
        <p class="nv-label">General</p>
        <ng-container *ngTemplateOutlet="list; context: { $implicit: items() }" />
      </nav>

      <ng-template #list let-items>
        <ul>
          @for (it of items; track it.key) {
            <li>
              @if (it.children) {
                <button type="button" class="nv-item" [class.is-on]="on(it)" [attr.aria-expanded]="open() === it.key" (click)="toggle(it.key)" [attr.title]="compact() ? it.label : null">
                  <svg viewBox="0 0 24 24" [innerHTML]="svg(it.icon)" aria-hidden="true"></svg><span>{{ it.label }}</span>
                  @if (it.badge && opp() && open() !== it.key) { <em class="nv-badge">{{ opp() }}</em> }
                  <svg class="nv-chev" [class.is-open]="open() === it.key" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
                </button>
                @if (open() === it.key) {
                  <div class="nv-sub">
                    @for (c of it.children; track c.url) {
                      <a [routerLink]="c.url" [class.is-on]="here(c.url)">{{ c.label }}@if (c.badge && opp()) { <em class="nv-badge">{{ opp() }}</em> }</a>
                    }
                  </div>
                }
              } @else {
                <a class="nv-item" [routerLink]="it.url" [class.is-on]="on(it)" [attr.aria-current]="on(it) ? 'page' : null" [attr.title]="compact() ? it.label : null">
                  <svg viewBox="0 0 24 24" [innerHTML]="svg(it.icon)" aria-hidden="true"></svg><span>{{ it.label }}</span>
                </a>
              }
            </li>
          }
        </ul>
      </ng-template>

      <div class="nv-news">
        <p class="nv-news__k">Novedades</p>
        <p class="nv-news__t">Qué hay de nuevo</p>
        <p class="nv-news__d">Últimas mejoras y cambios del portal.</p>
        <a routerLink="/dashboard/support">Ver más</a>
      </div>


      <div class="nv-user-wrap">
        <button type="button" class="nv-user" (click)="userOpen.set(!userOpen())" [attr.aria-expanded]="userOpen()" aria-haspopup="menu" aria-label="Opciones de la cuenta">
          <span class="nv-ava">{{ ini }}</span>
          <span class="nv-user__t"><b>{{ nombre || 'Mi cuenta' }}</b><small>{{ email || rol }}</small></span>
          <svg class="nv-updown" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 9 4-4 4 4M8 15l4 4 4-4"/></svg>
        </button>
        @if (userOpen()) {
          <div class="nv-menu nv-menu--user" role="menu">
            @if (cuentaColab().length) {
              <p class="nv-menu__h">Cuenta</p>
              @for (c of cuentaColab(); track c.url) {
                <a role="menuitem" [routerLink]="c.url" [class.is-on]="here(c.url)" (click)="userOpen.set(false)">{{ c.label }}</a>
              }
              <hr />
            }
            @if (isMaster()) {
              <p class="nv-menu__h">Administrador</p>
              @for (it of adminItems; track it.key) {
                @if (it.children) {
                  <p class="nv-menu__g">{{ it.label }}</p>
                  @for (c of it.children; track c.url) {
                    <a role="menuitem" class="is-sub" [routerLink]="c.url" [class.is-on]="here(c.url)" (click)="userOpen.set(false)">{{ c.label }}</a>
                  }
                } @else {
                  <a role="menuitem" class="is-g" [routerLink]="it.url" [class.is-on]="on(it)" (click)="userOpen.set(false)">{{ it.label }}</a>
                }
              }
              <hr />
            }
            <button type="button" role="menuitem" class="is-out" (click)="userOpen.set(false); logout.emit()">Cerrar sesión</button>
          </div>
        }
      </div>
    </aside>
  `,
})
export class SideNavComponent {
  readonly currentUrl = input<string | null>(null);
  readonly logoSrc = input<string | null>(null);
  readonly compact = input(false);
  readonly logout = output<void>();

  private readonly san = inject(DomSanitizer);
  private readonly tokens = inject(RefreshTokenService);
  private readonly auth = inject(AuthService);
  readonly scope = inject(CollaboratorScopeService);
  private readonly svgCache = new Map<string, SafeHtml>();

  readonly brand = inject(BrandModulesService);
  /** Marca blanca sin logo cargado (en local los logos están en S3): se muestra su nombre. */
  readonly marcaSinLogo = computed(() => {
    const c = this.brand.config();
    return c && !c.images.some(i => i.kind === 'logo') ? c.name : null;
  });
  /** Colaborador (normal o de marca blanca): mismas reglas que el menú anterior (layout.helpers.ts). */
  private ok(code: string): boolean { return this.brand.brandAllows(code); }

  readonly items = computed(() => this.buildItems());
  private buildItems(): NavItem[] {
    const colab = !getUserRoles(this.auth.currentUser()).includes('Master');
    return ([
    { key: 'panel', label: 'Panel de control', icon: 'panel', url: '/dashboard/inicio', match: ['/dashboard/inicio'] },
    { show: this.ok('contracts'), key: 'contratos', label: 'Contratos', icon: 'contratos', url: '/dashboard/contratos/contratos', match: ['/dashboard/contratos'] },
    { show: this.ok('comparator'), key: 'comparador', label: 'Comparador', icon: 'comparador', url: '/dashboard/comparator', match: ['/dashboard/comparador', '/dashboard/comparator'] },
    { show: this.ok('sips'), key: 'sips', label: 'Consulta SIPS', icon: 'sips', url: '/dashboard/sips', match: ['/dashboard/consulta-sips', '/dashboard/sips'] },
    { show: this.ok('support'), key: 'soporte', label: 'Soporte', icon: 'soporte', url: '/dashboard/support', match: ['/dashboard/support'] },
    // Analítica oculta de momento (Javi, 21-12-2026); las páginas siguen existiendo.
    { show: false, key: 'analitica', label: 'Analítica', icon: 'analitica', match: ['/dashboard/resumen', '/dashboard/analytics'], badge: true, children: [
      ...(this.ok('contracts') ? [{ label: 'Resumen', url: '/dashboard/resumen' }] : []),
      ...(this.ok('opportunities') ? [{ label: 'Oportunidades', url: '/dashboard/analytics/opportunities/luz', badge: true }] : []),
    ] },
    { show: !colab && this.ok('markets'), key: 'mercado', label: 'Mercado', icon: 'mercado', url: '/dashboard/markets', match: ['/dashboard/markets'] },
    { show: this.brand.isBrandOwner(), key: 'productos', label: 'Productos', icon: 'productos', url: '/dashboard/productos', match: ['/dashboard/productos'] },
    { key: 'facturacion', label: 'Facturación', icon: 'facturacion', url: '/dashboard/autofacturas', match: ['/dashboard/autofacturas'] },
  ] as NavItem[]).filter(it => it.show !== false && (!it.children || it.children.length > 0));
  }

  /** Cuenta del colaborador (normal o admin de marca blanca), como en el menú anterior. */
  readonly cuentaColab = computed(() => {
    if (this.isMaster()) return [];
    const owner = this.brand.isBrandOwner(), hasBrand = !!this.brand.brandId();
    return [
      ...(!owner && this.ok('userDetail') ? [{ label: 'Comerciales', url: '/dashboard/settings/my-comercials' }] : []),
      ...(!owner && this.ok('commissions') ? [{ label: 'Comisiones', url: '/dashboard/settings/sub-user-commissions' }] : []),
      ...(owner ? [{ label: 'Mis colaboradores', url: '/dashboard/settings/my-collaborators' }] : []),
      ...((owner && this.ok('apiIntegration')) || (!hasBrand && this.brand.hasApiCredential()) ? [{ label: 'Integración API', url: '/dashboard/settings/api-integration' }] : []),
    ];
  });

  /** «Administrador»: va dentro del menú del usuario (abajo). Solo Master. */
  readonly adminItems: NavItem[] = [
    { key: 'ajustes', label: 'Ajustes', icon: 'ajustes', match: ['/dashboard/settings/users', '/dashboard/tariffs', '/dashboard/settings/commission', '/dashboard/landings'], children: [
      { label: 'Usuarios', url: '/dashboard/settings/users' },
      { label: 'Producto y tarifas', url: '/dashboard/tariffs' },
      { label: 'Comisiones', url: '/dashboard/settings/commission' },
      { label: 'Landings y leads web', url: '/dashboard/landings' },
    ] },
    { key: 'altas', label: 'Alta colaboradores', icon: 'altas', match: ['/dashboard/collaborator-reviews', '/dashboard/collaborator-contracts', '/dashboard/templates'], children: [
      { label: 'Revisión de altas', url: '/dashboard/collaborator-reviews' },
      { label: 'Contratos colaboradores', url: '/dashboard/collaborator-contracts' },
      { label: 'Editar contrato', url: '/dashboard/templates' },
    ] },
    { key: 'marcas', label: 'Marcas blancas', icon: 'marcas', match: ['/dashboard/brands', '/dashboard/precios-marcas'], children: [
      { label: 'Marcas', url: '/dashboard/brands' },
      { label: 'Aprobación de precios', url: '/dashboard/precios-marcas' },
    ] },
  ];

  readonly open = signal<string | null>(null);
  readonly userOpen = signal(false);
  readonly orgOpen = signal(false);
  /** El menú de cartera sale a la derecha del botón, por encima del contenido (como en el vídeo). */
  readonly orgPos = signal({ top: 0, left: 0 });
  openOrg(e: MouseEvent): void {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.orgPos.set({ top: r.top, left: r.right + 8 });
    this.orgOpen.set(!this.orgOpen());
  }
  readonly opp = signal('');
  readonly isMaster = computed(() => getUserRoles(this.auth.currentUser()).includes('Master'));

  private readonly payload = this.tokens.decodePayload() ?? {};
  readonly nombre = (() => {
    let n = String(this.payload['fullName'] ?? '').trim();
    try { n = decodeURIComponent(escape(n)); } catch { /* ya venía bien */ }
    return n.split(/\s+/).slice(0, 2).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  })();
  readonly email = String(this.payload['email'] ?? this.payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress'] ?? '');
  readonly ini = (this.nombre || 'A').split(' ').map(w => w.charAt(0)).join('').slice(0, 2);
  readonly rol = String(this.payload['role'] ?? this.payload['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] ?? 'Colaborador');
  readonly profileUrl = (() => { const id = this.tokens.getUserIdFromToken(); return id ? `/dashboard/settings/users/${id}` : null; })();

  constructor() {
    // Abre el grupo de la página actual.
    effect(() => { const u = this.currentUrl() ?? ''; for (const it of this.items()) if (it.children && it.match.some(m => u.startsWith(m))) this.open.set(it.key); });
    // El contador de oportunidades lo calcula el menú del paquete (variable CSS --opp-count); se lee de ahí.
    if (typeof window !== 'undefined') {
      let n = 0;
      const read = () => {
        const b = document.querySelector('lib-apolo-sidebar [data-opp-parent="true"]');
        const v = b ? getComputedStyle(b).getPropertyValue('--opp-count').trim().replace(/^["']|["']$/g, '') : '';
        if (v) this.opp.set(v); else if (n++ < 20) setTimeout(read, 1000);
      };
      setTimeout(read, 800);
    }
  }

  @HostListener('document:click', ['$event'])
  onDoc(e: MouseEvent): void {
    const t = e.target as HTMLElement;
    if (!t.closest('.nv-org-wrap')) this.orgOpen.set(false);
    if (!t.closest('.nv-user-wrap')) this.userOpen.set(false);
  }

  svg(k: string): SafeHtml { let s = this.svgCache.get(k); if (!s) { s = this.san.bypassSecurityTrustHtml(IC[k] ?? ''); this.svgCache.set(k, s); } return s; }
  here(url: string): boolean { const u = this.currentUrl() ?? ''; return u === url || u.startsWith(url + '/') || u.startsWith(url + '?'); }
  on(it: NavItem): boolean { const u = this.currentUrl() ?? ''; return it.match.some(m => u.startsWith(m)); }
  toggle(k: string): void { this.open.set(this.open() === k ? null : k); }
}
