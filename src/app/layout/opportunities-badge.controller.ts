import { computed, DestroyRef } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '@apolo-energies/auth';
import { getUserRoles } from '../core/helpers/auth.utils';
import { OpportunityCountsStore } from '../core/services/opportunity-counts.store';

export interface OpportunitiesBadgeDeps {
  countsStore: OpportunityCountsStore;
  auth: AuthService;
  router: Router;
  destroyRef: DestroyRef;
}

/** Ruta del tablero de oportunidades — ver refresh(). */
const OPPORTUNITIES_BOARD_URL = '/dashboard/analytics/opportunities';

/**
 * Contador de oportunidades pendientes del menú: expone los counts de Luz/Gas
 * (derivados del OpportunityCountsStore compartido) y alimenta el store.
 */
export class OpportunitiesBadgeController {
  constructor(private readonly deps: OpportunitiesBadgeDeps) {}

  private readonly isColaborador = computed(() => {
    const roles = getUserRoles(this.deps.auth.currentUser());
    return (roles.includes('Colaborador') || roles.includes('Colaborador - Referenciador')) && !roles.includes('Master');
  });

  // Gas de oportunidades aún no disponible para Colaboradores; se fuerza a 0
  // aunque el store/backend lo devuelva.
  readonly luzCount = computed(() => this.deps.countsStore.badges()?.electricity ?? 0);
  readonly gasCount = computed(() => this.isColaborador() ? 0 : (this.deps.countsStore.badges()?.gas ?? 0));

  /**
   * Alimenta el store de contadores del sidebar:
   * - Si aterrizamos en la página del board, esperamos a que OpportunitiesBoard llame a
   *   store.update() con los contadores que ya vienen en la respuesta de /opportunities/board;
   *   como fallback, disparamos /opportunities/summary tras 2s por si el board falla al cargar.
   * - Si estamos en cualquier otra ruta, pedimos /opportunities/summary directamente.
   */
  refresh(): void {
    const onBoard = this.deps.router.url.startsWith(OPPORTUNITIES_BOARD_URL);
    if (onBoard) {
      setTimeout(() => this.deps.countsStore.ensureLoaded(), 2000);
    } else {
      this.deps.countsStore.ensureLoaded();
    }
  }
}
