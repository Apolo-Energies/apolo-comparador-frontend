import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { RefreshTokenService } from '../core/services/refresh-token.service';

interface NavItem { key: string; label: string; icon: string; url?: string; match: string[]; children?: { label: string; url: string; badge?: boolean }[]; badge?: boolean }

/** Iconos lineales (viewBox 24, trazo 1,8): el mismo grosor en todos para que el menú se vea nítido. */
const IC: Record<string, string> = {
  panel: '<rect x="3.5" y="3.5" width="7" height="7" rx="3.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="3.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="3.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="2.5"/>',
  contratos: '<rect x="5" y="3" width="14" height="18" rx="4"/><path d="M9 9h6M9 13h6M9 17h3"/>',
  analitica: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M8 16v-3M12 16V8M16 16v-5"/>',
  comparador: '<circle cx="7" cy="7" r="3"/><circle cx="17" cy="17" r="3"/><path d="M10 7h5a2 2 0 0 1 2 2v5M14 17H9a2 2 0 0 1-2-2v-5"/>',
  sips: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/><path d="M11 8v3l2 1.5"/>',
  facturacion: '<path d="M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-3-2-3 2-3-2-3 2z"/><path d="M9.5 8.5h5M9.5 12.5h5"/>',
  soporte: '<path d="M4 13v-1a8 8 0 0 1 16 0v1"/><rect x="3" y="13" width="4" height="6" rx="2"/><rect x="17" y="13" width="4" height="6" rx="2"/><path d="M19 19a3 3 0 0 1-3 3h-2"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8c.9 0 1.6.7 1.7 1.6l.1.8c.6.2 1.1.5 1.6.9l.7-.4c.8-.4 1.8-.2 2.3.6.5.8.2 1.8-.5 2.3l-.7.4c.1.6.1 1.2 0 1.8l.7.4c.7.5 1 1.5.5 2.3-.5.8-1.5 1-2.3.6l-.7-.4c-.5.4-1 .7-1.6.9l-.1.8c-.1.9-.8 1.6-1.7 1.6s-1.6-.7-1.7-1.6l-.1-.8a6 6 0 0 1-1.6-.9l-.7.4c-.8.4-1.8.2-2.3-.6-.5-.8-.2-1.8.5-2.3l.7-.4a6 6 0 0 1 0-1.8l-.7-.4c-.7-.5-1-1.5-.5-2.3.5-.8 1.5-1 2.3-.6l.7.4c.5-.4 1-.7 1.6-.9l.1-.8c.1-.9.8-1.6 1.7-1.6z"/>',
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
    <aside class="sn" [attr.data-v]="v()">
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
    <div class="mv-picker mv-picker--on" role="group" aria-label="Versión del menú lateral">
      <span class="mv-picker__t">Menú</span>
      @for (o of vs; track o.id) { <button type="button" [class.is-on]="v() === o.id" (click)="setV(o.id)"><b>{{ $index + 1 }}</b>{{ o.l }}</button> }
    </div>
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

  readonly vs = [{ id: 'a', l: 'Píldora' }, { id: 'b', l: 'Fichas' }, { id: 'c', l: 'Negro' }, { id: 'd', l: 'Flotante' }, { id: 'e', l: 'Aire' }];
  readonly v = signal((() => { try { const x = localStorage.getItem('apolo-sn-v'); return x && 'abcde'.includes(x) ? x : 'a'; } catch { return 'a'; } })());
  setV(x: string): void { this.v.set(x); try { localStorage.setItem('apolo-sn-v', x); } catch { /* sin almacenamiento */ } }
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
