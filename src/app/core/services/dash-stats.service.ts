import { Injectable, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { ContractService } from './contract.service';
import { TramitacionItem, TramitacionService } from './tramitacion.service';
import { CollaboratorScopeService } from './collaborator-scope.service';
import { ContratoClienteRow } from '../models/contrato.model';

/**
 * Cifras compartidas por el menú lateral, la barra superior
 * y el Panel de control. Carga todos los contratos una vez por colaborador elegido.
 */
@Injectable({ providedIn: 'root' })
export class DashStatsService {
  private readonly contracts = inject(ContractService);
  private readonly tram = inject(TramitacionService);
  private readonly scope = inject(CollaboratorScopeService);

  /** Periodo del Panel (días): lo elige la barra superior y lo usan las cifras y gráficas. */
  readonly days = signal(30);
  readonly rows = signal<ContratoClienteRow[] | null>(null);
  readonly inc = signal<TramitacionItem[] | null>(null);
  private started = false;
  private readonly injector = inject(Injector);

  /** Arranca la carga la primera vez que alguien la pide y la repite al cambiar de colaborador. */
  ensure(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    effect(() => {
      const t = this.scope.selected()?.id;
      untracked(() => this.load(t));
    }, { injector: this.injector });
  }

  load(target?: string): void {
    this.rows.set(null); this.inc.set(null);
    this.contracts.getContratos({ limit: 20000, orderBy: 'FechaCreacion', targetUserId: target }).subscribe({
      next: r => this.rows.set(r.data ?? []),
      error: () => this.rows.set([]),
    });
    this.tram.getIncidencias(undefined, target).subscribe({
      next: r => this.inc.set(r ?? []),
      error: () => this.inc.set([]),
    });
  }

  readonly counts = computed(() => {
    const d = this.rows();
    if (!d) return null;
    const up = (r: ContratoClienteRow) => (r.EstadoResumen ?? '').toUpperCase();
    const porFirmar = d.filter(r => r.EstadoFirma === 'pendiente').length;
    const caducadas = d.filter(r => r.EstadoFirma === 'expirado' || r.EstadoFirma === 'cancelado').length;
    const tramitar = d.filter(r => up(r) === 'PARA_TRAMITAR').length;
    const activos = d.filter(r => up(r) === 'ACTIVO');
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const altasMes = d.filter(r => (r.FechaCreacion ?? '').startsWith(ym)).reduce((a, r) => a + (r.CUPS?.length || 1), 0);
    return {
      contratos: d.length,
      porFirmar, caducadas, tramitar,
      incidencias: this.inc()?.length ?? 0,
      activosCups: activos.reduce((a, r) => a + (r.CUPS?.length || 1), 0),
      altasMes,
    };
  });
}
