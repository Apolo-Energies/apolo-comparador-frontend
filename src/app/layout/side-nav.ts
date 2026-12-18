import { ChangeDetectionStrategy, Component, HostListener, computed, effect, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { AuthService } from '@apolo-energies/auth';
import { RefreshTokenService } from '../core/services/refresh-token.service';
import { CollaboratorScopeService } from '../core/services/collaborator-scope.service';
import { getUserRoles } from '../core/helpers/auth.utils';

interface NavItem { key: string; label: string; icon: string; url?: string; match: string[]; children?: { label: string; url: string; badge?: boolean }[]; badge?: boolean }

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
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="nv" [class.is-peek]="peek()" (mouseenter)="peek.set(compact())" (mouseleave)="peek.set(false)">
      <div class="nv-top">
        <a routerLink="/dashboard/inicio" class="nv-brand" aria-label="Ir al Panel de control">
          @if (logoSrc()) { <img [src]="logoSrc()" alt="Apolo Energies" /> }
        </a>
        <button type="button" class="nv-fold" (click)="fold.emit()" [attr.aria-label]="compact() ? 'Desplegar el menú' : 'Plegar el menú'" [attr.title]="compact() ? 'Desplegar el menú' : 'Plegar el menú'">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15"/></svg>
        </button>
      </div>

      <div class="nv-org-wrap">
        <button type="button" class="nv-org" [class.is-static]="!isMaster()" (click)="isMaster() && openOrg($event)" [attr.aria-expanded]="isMaster() ? orgOpen() : null" aria-haspopup="menu"
                [attr.title]="scope.selected() ? 'Viendo la cartera de ' + scope.selected()!.name : 'Apolo Energies'">
          <i class="nv-dot" aria-hidden="true"></i>
          <span class="nv-org__t">{{ scope.selected()?.name ?? 'Apolo Energies' }}</span>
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
      </nav>

      <div class="nv-news">
        <p class="nv-news__k">Novedades</p>
        <p class="nv-news__t">Qué hay de nuevo</p>
        <p class="nv-news__d">Últimas mejoras y cambios del portal.</p>
        <a routerLink="/dashboard/support">Ver más</a>
      </div>

      <div class="nv-foot">
        <a routerLink="/dashboard/support" class="nv-link" [class.is-on]="here('/dashboard/support')" title="Centro de ayuda"><svg viewBox="0 0 24 24" [innerHTML]="svg('ayuda')" aria-hidden="true"></svg><span>Centro de ayuda</span></a>
        <a routerLink="/dashboard/settings/users" class="nv-link" [class.is-on]="here('/dashboard/settings')" title="Ajustes"><svg viewBox="0 0 24 24" [innerHTML]="svg('ajustes')" aria-hidden="true"></svg><span>Ajustes</span></a>
      </div>

      <div class="nv-user-wrap">
        <button type="button" class="nv-user" (click)="userOpen.set(!userOpen())" [attr.aria-expanded]="userOpen()" aria-haspopup="menu" aria-label="Opciones de la cuenta">
          <span class="nv-ava">{{ ini }}</span>
          <span class="nv-user__t"><b>{{ nombre || 'Mi cuenta' }}</b><small>{{ email || rol }}</small></span>
          <svg class="nv-updown" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 9 4-4 4 4M8 15l4 4 4-4"/></svg>
        </button>
        @if (userOpen()) {
          <div class="nv-menu nv-menu--user" role="menu">
            @if (profileUrl) { <a role="menuitem" [routerLink]="profileUrl" (click)="userOpen.set(false)">Mi perfil</a> }
            <a role="menuitem" routerLink="/dashboard/settings/users" (click)="userOpen.set(false)">Usuarios</a>
            <a role="menuitem" routerLink="/dashboard/settings/my-collaborators" (click)="userOpen.set(false)">Mis colaboradores</a>
            <a role="menuitem" routerLink="/dashboard/settings/commission" (click)="userOpen.set(false)">Comisiones</a>
            <hr />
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
  /** Plegar o desplegar el menú (lo decide Layout). */
  readonly fold = output<void>();

  private readonly san = inject(DomSanitizer);
  private readonly tokens = inject(RefreshTokenService);
  private readonly auth = inject(AuthService);
  readonly scope = inject(CollaboratorScopeService);
  private readonly svgCache = new Map<string, SafeHtml>();

  readonly items: NavItem[] = [
    { key: 'panel', label: 'Panel de control', icon: 'panel', url: '/dashboard/inicio', match: ['/dashboard/inicio'] },
    { key: 'contratos', label: 'Contratos', icon: 'contratos', url: '/dashboard/contratos/contratos', match: ['/dashboard/contratos'] },
    { key: 'analitica', label: 'Analítica', icon: 'analitica', match: ['/dashboard/resumen', '/dashboard/markets', '/dashboard/analytics'], badge: true, children: [
      { label: 'Resumen', url: '/dashboard/resumen' },
      { label: 'Mercado', url: '/dashboard/markets' },
      { label: 'Oportunidades', url: '/dashboard/analytics/opportunities/luz', badge: true },
    ] },
    { key: 'comparador', label: 'Comparador', icon: 'comparador', url: '/dashboard/comparador', match: ['/dashboard/comparador', '/dashboard/comparator'] },
    { key: 'sips', label: 'Consulta SIPS', icon: 'sips', url: '/dashboard/consulta-sips', match: ['/dashboard/consulta-sips', '/dashboard/sips'] },
    { key: 'facturacion', label: 'Facturación', icon: 'facturacion', url: '/dashboard/autofacturas', match: ['/dashboard/autofacturas'] },
  ];

  readonly open = signal<string | null>(null);
  readonly userOpen = signal(false);
  readonly orgOpen = signal(false);
  /** Forma 3: plegado en iconos, se abre por encima del contenido al pasar el ratón. */
  readonly peek = signal(false);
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
    effect(() => { const u = this.currentUrl() ?? ''; for (const it of this.items) if (it.children && it.match.some(m => u.startsWith(m))) this.open.set(it.key); });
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
  toggle(k: string): void { if (this.compact()) this.fold.emit(); this.open.set(this.open() === k ? null : k); }
}
