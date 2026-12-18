import { ChangeDetectionStrategy, Component, HostListener, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Crumb } from './breadcrumbs';
import { DashStatsService } from '../core/services/dash-stats.service';
import { CollaboratorScopeService } from '../core/services/collaborator-scope.service';
import { NocheToneService } from './noche-tone.service';

const PERIODOS = [{ d: 7, l: 'Últimos 7 días' }, { d: 30, l: 'Últimos 30 días' }, { d: 90, l: 'Últimos 90 días' }];

/**
 * Barra superior (estilo del vídeo de referencia): título a la izquierda y, a la derecha, periodo,
 * rango de fechas, «Alta rápida» y el menú de tres puntos. Los dos primeros solo en el Panel.
 */
@Component({
  selector: 'app-noche-top',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="nt">
      <button type="button" class="nt-menubtn" (click)="menu.emit()" [attr.aria-label]="menuHidden() ? 'Mostrar el menú' : 'Ocultar el menú'" [attr.title]="menuHidden() ? 'Mostrar el menú' : 'Ocultar el menú'">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15"/></svg>
      </button>
      <div class="nt-l">
        @if (trail().length > 1) {
          <nav class="nt-crumbs" aria-label="Ruta de navegación">
            @for (c of trail().slice(0, -1); track $index) {
              @if (c.url) { <a [routerLink]="c.url" [queryParams]="c.queryParams ?? null">{{ c.label }}</a> } @else { <span>{{ c.label }}</span> }
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
            }
          </nav>
        }
        <h1>{{ title() }}</h1>
      </div>
      <div class="nt-r">
        @if (isPanel()) {
          <div class="nt-pop">
            <button type="button" class="nt-btn" (click)="perOpen.set(!perOpen())" [attr.aria-expanded]="perOpen()" aria-haspopup="menu">
              {{ perLabel() }}<svg class="nt-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>
            </button>
            @if (perOpen()) {
              <div class="nt-menu" role="menu">
                @for (p of periodos; track p.d) {
                  <button type="button" role="menuitemradio" [attr.aria-checked]="stats.days() === p.d" (click)="stats.days.set(p.d); perOpen.set(false)">
                    {{ p.l }}@if (stats.days() === p.d) { <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg> }
                  </button>
                }
              </div>
            }
          </div>
          <span class="nt-btn nt-btn--static">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>{{ rango() }}
          </span>
        }
        @if (quickUrl()) {
          <a class="nt-btn" [routerLink]="quickUrl()" title="Alta rápida: nuevo contrato de luz o gas">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/></svg>Alta rápida
          </a>
        }
        <div class="nt-tone" role="group" aria-label="Modo de color">
          <button type="button" [attr.aria-pressed]="tone.tone() === 'light'" (click)="tone.set('light')" aria-label="Modo blanco" title="Modo blanco">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>
          </button>
          <button type="button" [attr.aria-pressed]="tone.tone() === 'dark'" (click)="tone.set('dark')" aria-label="Modo negro" title="Modo negro">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>
          </button>
        </div>
        <div class="nt-pop">
          <button type="button" class="nt-btn nt-btn--icon" (click)="moreOpen.set(!moreOpen())" [attr.aria-expanded]="moreOpen()" aria-haspopup="menu" aria-label="Más opciones">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/></svg>
          </button>
          @if (moreOpen()) {
            <div class="nt-menu nt-menu--r" role="menu">
              <a role="menuitem" routerLink="/dashboard/contratos/contratos" (click)="moreOpen.set(false)">Ver contratos</a>
              <a role="menuitem" routerLink="/dashboard/resumen" (click)="moreOpen.set(false)">Ver resumen</a>
              @if (scope.selected()) { <button type="button" role="menuitem" (click)="scope.select(null); moreOpen.set(false)">Quitar filtro de colaborador</button> }
            </div>
          }
        </div>
      </div>
    </header>
  `,
})
export class NocheTopComponent {
  readonly url = input<string | null>('');
  readonly crumbs = input<Crumb[]>([]);
  readonly quickUrl = input<string | null>(null);
  readonly menuHidden = input(false);
  /** Forma 1: el botón para ocultar el menú vive en la barra superior. */
  readonly menu = output<void>();

  readonly stats = inject(DashStatsService);
  readonly scope = inject(CollaboratorScopeService);
  readonly tone = inject(NocheToneService);
  readonly periodos = PERIODOS;
  readonly perOpen = signal(false);
  readonly moreOpen = signal(false);

  private readonly path = computed(() => (this.url() ?? '').split(/[?#]/)[0]);
  readonly isPanel = computed(() => this.path().startsWith('/dashboard/inicio') || this.path() === '/dashboard');
  readonly trail = computed<Crumb[]>(() => (this.isPanel() ? [] : this.crumbs()));
  readonly title = computed(() => {
    if (this.isPanel()) return 'Hola de nuevo';
    const t = this.trail();
    return t.length ? t[t.length - 1].label : 'Apolo Energies';
  });
  readonly perLabel = computed(() => PERIODOS.find(p => p.d === this.stats.days())?.l ?? '');
  readonly rango = computed(() => {
    const to = new Date(), from = new Date(to.getTime() - (this.stats.days() - 1) * 86400000);
    const f = (d: Date, y: boolean) => new Intl.DateTimeFormat('es-ES', y ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' }).format(d).replace(/\./g, '');
    return `${f(from, from.getFullYear() !== to.getFullYear())} – ${f(to, true)}`;
  });

  @HostListener('document:click', ['$event'])
  onDoc(e: MouseEvent): void {
    if (!(e.target as HTMLElement).closest('.nt-pop')) { this.perOpen.set(false); this.moreOpen.set(false); }
  }
}
