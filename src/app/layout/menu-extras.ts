import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ContractService } from '../core/services/contract.service';
import { TramitacionService } from '../core/services/tramitacion.service';
import { CollaboratorScopeService } from '../core/services/collaborator-scope.service';
import { RefreshTokenService } from '../core/services/refresh-token.service';
import { ContratoClienteRow } from '../core/models/contrato.model';

const nf = new Intl.NumberFormat('es-ES');
const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

/**
 * Bloques nuevos para el menú lateral (versiones de prueba). Se pintan aquí y el layout los
 * mueve dentro del menú: `.mx-top` bajo el logo y `.mx-bottom` encima de «Cerrar sesión».
 * Qué bloques se ven lo decide styles.css según body[data-menu].
 */
@Component({
  selector: 'app-menu-extras',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-top">
      <div class="mx-user">
        <span class="mx-ava">{{ ini }}</span>
        <span class="mx-user__t"><b>{{ nombre || 'Mi cuenta' }}</b><small>{{ scopeTxt() }}</small></span>
        <a class="mx-user__go" routerLink="/dashboard/support" aria-label="Soporte"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 003.4 0"/></svg>@if (s().inc) {<i></i>}</a>
      </div>
      <form class="mx-search" (submit)="buscar($event, q.value)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
        <input #q type="search" placeholder="Buscar cliente o CUPS" aria-label="Buscar cliente o CUPS" />
        <kbd>↵</kbd>
      </form>
      <div class="mx-actions">
        <a routerLink="/dashboard/fast-discharge/select-type" class="is-main"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>Alta rápida</a>
        <a routerLink="/dashboard/comparador"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v16M17 4v16M3 8l4-4 4 4M13 16l4 4 4-4"/></svg>Comparar</a>
      </div>
    </div>

    <div class="mx-bottom">
      <a class="mx-goal" routerLink="/dashboard/contratos/contratos">
        <span class="mx-goal__h"><span>Altas de {{ mes }}</span><em [class.is-down]="(s().dif ?? 0) < 0">{{ s().dif == null ? '' : (s().dif! > 0 ? '+' : '') + nf1(s().dif!) + ' %' }}</em></span>
        <b>{{ nf(s().mesC) }}<small> CUPS</small></b>
        <span class="mx-bar"><i [style.width.%]="s().pct"></i></span>
        <small class="mx-goal__s">{{ s().pct >= 100 ? 'Ya supera las ' + nf(s().prevC) + ' del mes pasado' : nf(s().prevC) + ' el mes pasado · ' + nf(s().pct) + ' %' }}</small>
      </a>
      <div class="mx-stats">
        <a routerLink="/dashboard/contratos/contratos"><small>CUPS</small><b>{{ nf(s().cups) }}</b></a>
        <a routerLink="/dashboard/contratos/contratos"><small>GWh</small><b>{{ nf1(s().kwh / 1e6) }}</b></a>
        <a routerLink="/dashboard/contratos/contratos" [queryParams]="{ estado: 'para_firma' }"><small>Por firmar</small><b>{{ nf(s().firmar) }}</b></a>
        <a routerLink="/dashboard/contratos/contratos" [queryParams]="{ tramitacion: 1 }" [class.is-alert]="s().inc + s().cad > 0"><small>Avisos</small><b>{{ nf(s().inc + s().cad) }}</b></a>
      </div>
      @if (s().cad || s().inc) {
        <a class="mx-alert" routerLink="/dashboard/contratos/contratos" [queryParams]="{ tramitacion: 1 }">
          <span class="mx-alert__i"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17h.01"/></svg></span>
          <span><b>{{ s().inc ? nf(s().inc) + ' incidencias' : nf(s().cad) + ' firmas caducadas' }}</b><small>{{ s().inc ? 'Necesitan respuesta' : 'Hay que reenviarlas' }}</small></span>
          <span class="mx-alert__go">→</span>
        </a>
      }
      <a class="mx-help" routerLink="/dashboard/support">
        <b>¿Le echamos una mano?</b><small>Escríbanos y le respondemos el mismo día.</small><span>Abrir soporte →</span>
      </a>
    </div>
  `,
})
export class MenuExtrasComponent {
  readonly host = inject(ElementRef<HTMLElement>);
  private readonly router = inject(Router);
  private readonly contracts = inject(ContractService);
  private readonly tramitacion = inject(TramitacionService);
  private readonly scope = inject(CollaboratorScopeService);
  private readonly tokens = inject(RefreshTokenService);

  readonly nombre = (() => {
    let n = String(this.tokens.decodePayload()?.['fullName'] ?? '').trim();
    try { n = decodeURIComponent(escape(n)); } catch { /* ya venía bien */ }
    return n.split(/\s+/).slice(0, 2).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  })();
  readonly ini = (this.nombre || 'A').split(' ').map(w => w.charAt(0)).join('').slice(0, 2);
  readonly mes = new Intl.DateTimeFormat('es-ES', { month: 'long' }).format(new Date());
  readonly scopeTxt = computed(() => this.scope.selected()?.name ? 'Viendo: ' + this.scope.selected()!.name : 'Colaborador · todos');

  private readonly rows = signal<ContratoClienteRow[]>([]);
  private readonly inc = signal(0);

  constructor() {
    effect(() => {
      const target = this.scope.selected()?.id;
      untracked(() => {
        this.contracts.getContratos({ limit: 20000, orderBy: 'FechaCreacion', targetUserId: target }).subscribe({ next: r => this.rows.set(r.data ?? []), error: () => this.rows.set([]) });
        this.tramitacion.getIncidencias(undefined, target).subscribe({ next: r => this.inc.set((r ?? []).length), error: () => this.inc.set(0) });
      });
    });
  }

  readonly s = computed(() => {
    const now = new Date(); const y = now.getFullYear(), m = now.getMonth();
    let cups = 0, kwh = 0, mesC = 0, prevC = 0, firmar = 0, cad = 0;
    for (const r of this.rows()) {
      const c = r.CUPS?.length || 1; cups += c; kwh += r.ConsumoTotal || 0;
      if (r.EstadoFirma === 'pendiente' || ((r.EstadoResumen ?? '').toUpperCase() === 'PARA_FIRMA' && !r.EstadoFirma)) firmar++;
      if (r.EstadoFirma === 'expirado' || r.EstadoFirma === 'cancelado') cad++;
      const d = r.FechaCreacion ? new Date(r.FechaCreacion) : null; if (!d || isNaN(+d)) continue;
      if (d.getFullYear() === y && d.getMonth() === m) mesC += c;
      else if ((d.getFullYear() === y && d.getMonth() === m - 1) || (m === 0 && d.getFullYear() === y - 1 && d.getMonth() === 11)) prevC += c;
    }
    const pct = prevC ? Math.min(100, Math.round((mesC / prevC) * 100)) : 100;
    return { cups, kwh, mesC, prevC, firmar, cad, inc: this.inc(), pct, dif: prevC ? ((mesC - prevC) / prevC) * 100 : null };
  });

  nf(n: number): string { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  nf1(n: number): string { return nf1.format(n); }
  buscar(e: Event, q: string): void {
    e.preventDefault();
    const t = q.trim(); if (!t) return;
    this.router.navigate(['/dashboard/contratos/contratos'], { queryParams: { q: t } });
  }
}
