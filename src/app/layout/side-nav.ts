import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { RefreshTokenService } from '../core/services/refresh-token.service';

interface NavItem { key: string; label: string; icon: string; url?: string; match: string[]; children?: { label: string; url: string; badge?: boolean }[]; badge?: boolean }

/** Iconos lineales (viewBox 24, trazo 1,8): el mismo grosor en todos para que el menú se vea nítido. */
const IC: Record<string, string> = {
  panel: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  contratos: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  analitica: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  comparador: '<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>',
  sips: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/><path d="M11.5 7.5 9.5 11h3l-2 3.5"/>',
  facturacion: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  soporte: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 5 .3c0 1.7-2.5 2.2-2.5 3.7M12 17h.01"/>',
  ajustes: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
};

/**
 * Menú lateral propio (versión «lista con separadores», 16-12-2026): logo, opciones separadas por
 * líneas finas, raya azul en la activa, contadores discretos y la tarjeta del usuario abajo.
 */
@Component({
  selector: 'app-side-nav',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="sn">
      <a routerLink="/dashboard/inicio" class="sn-brand" aria-label="Ir al Panel de control">
        @if (logoSrc()) { <img [src]="logoSrc()" alt="Apolo Energies" /> }
      </a>
      <nav class="sn-nav" aria-label="Menú principal">
        @for (g of groups; track g.t) {
          <div class="sn-group">
            <p class="sn-label">{{ g.t }}</p>
            <ul>
              @for (it of g.items; track it.key) {
                <li>
                  @if (it.children) {
                    <button type="button" class="sn-item" [class.is-on]="on(it)" [attr.aria-expanded]="open() === it.key" (click)="toggle(it.key)">
                      <svg viewBox="0 0 24 24" [innerHTML]="svg(it.icon)" aria-hidden="true"></svg><span>{{ it.label }}</span>
                      @if (it.badge && opp() && open() !== it.key) { <em class="sn-badge">{{ opp() }}</em> }
                      <svg class="sn-chev" [class.is-open]="open() === it.key" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
                    </button>
                    @if (open() === it.key) {
                      <div class="sn-sub">
                        @for (c of it.children; track c.url) {
                          <a [routerLink]="c.url" [class.is-on]="here(c.url)">{{ c.label }}@if (c.badge && opp()) { <em class="sn-badge">{{ opp() }}</em> }</a>
                        }
                      </div>
                    }
                  } @else {
                    <a class="sn-item" [routerLink]="it.url" [class.is-on]="on(it)" [attr.aria-current]="on(it) ? 'page' : null">
                      <svg viewBox="0 0 24 24" [innerHTML]="svg(it.icon)" aria-hidden="true"></svg><span>{{ it.label }}</span>
                    </a>
                  }
                </li>
              }
            </ul>
          </div>
        }
      </nav>
      <div class="sn-user">
        <span class="sn-ava">{{ ini }}</span>
        <span class="sn-user__t"><b>{{ nombre || 'Mi cuenta' }}</b><small>{{ rol }}</small></span>
        <button type="button" class="sn-more" aria-label="Opciones de la cuenta" [attr.aria-expanded]="userOpen()" (click)="userOpen.set(!userOpen())">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg>
        </button>
        @if (userOpen()) {
          <div class="sn-pop" role="menu">
            @if (profileUrl) { <a role="menuitem" [routerLink]="profileUrl" (click)="userOpen.set(false)">Mi perfil</a> }
            <a role="menuitem" routerLink="/dashboard/settings/users" (click)="userOpen.set(false)">Ajustes</a>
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
  readonly logout = output<void>();

  private readonly san = inject(DomSanitizer);
  private readonly tokens = inject(RefreshTokenService);
  private readonly svgCache = new Map<string, SafeHtml>();

  readonly groups: { t: string; items: NavItem[] }[] = [
    { t: 'General', items: [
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
    ] },
    { t: 'Soporte', items: [
      { key: 'soporte', label: 'Soporte comercial', icon: 'soporte', url: '/dashboard/support', match: ['/dashboard/support'] },
      { key: 'ajustes', label: 'Ajustes', icon: 'ajustes', match: ['/dashboard/settings'], children: [
        { label: 'Usuarios', url: '/dashboard/settings/users' },
        { label: 'Mis colaboradores', url: '/dashboard/settings/my-collaborators' },
        { label: 'Comisiones', url: '/dashboard/settings/commission' },
      ] },
    ] },
  ];

  readonly open = signal<string | null>(null);
  readonly userOpen = signal(false);
  readonly opp = signal('');

  readonly nombre = (() => {
    let n = String(this.tokens.decodePayload()?.['fullName'] ?? '').trim();
    try { n = decodeURIComponent(escape(n)); } catch { /* ya venía bien */ }
    return n.split(/\s+/).slice(0, 2).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  })();
  readonly ini = (this.nombre || 'A').split(' ').map(w => w.charAt(0)).join('').slice(0, 2);
  readonly rol = String(this.tokens.decodePayload()?.['role'] ?? this.tokens.decodePayload()?.['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] ?? 'Colaborador');
  readonly profileUrl = (() => { const id = this.tokens.getUserIdFromToken(); return id ? `/dashboard/settings/users/${id}` : null; })();

  constructor() {
    // Abre el grupo de la página actual.
    effect(() => { const u = this.currentUrl() ?? ''; for (const g of this.groups) for (const it of g.items) if (it.children && it.match.some(m => u.startsWith(m))) this.open.set(it.key); });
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

  svg(k: string): SafeHtml { let s = this.svgCache.get(k); if (!s) { s = this.san.bypassSecurityTrustHtml(IC[k] ?? ''); this.svgCache.set(k, s); } return s; }
  here(url: string): boolean { const u = this.currentUrl() ?? ''; return u === url || u.startsWith(url + '/') || u.startsWith(url + '?'); }
  on(it: NavItem): boolean { const u = this.currentUrl() ?? ''; return it.match.some(m => u.startsWith(m)); }
  toggle(k: string): void { this.open.set(this.open() === k ? null : k); }
}
