import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { OpportunityService } from './opportunity.service';
import { OpportunitySidebarBadges } from '../models/opportunity.model';
import { CollaboratorScopeService } from './collaborator-scope.service';

// Cache de badges del sidebar; el board publica tras su fetch, el layout llena si falta.
// Los contadores son del colaborador elegido en la cabecera (Master): si cambia, se recargan.
@Injectable({ providedIn: 'root' })
export class OpportunityCountsStore {
  private oppService = inject(OpportunityService);
  private scope = inject(CollaboratorScopeService);

  readonly badges = signal<OpportunitySidebarBadges | null>(null);
  /** La última carga falló (para mostrar "Reintentar" en vez de cargar sin fin). */
  readonly failed = signal(false);
  private fetching = false;
  /** Colaborador para el que se cargaron los badges actuales ('' = todos; null = nada cargado). */
  private loadedFor: string | null = null;

  constructor() {
    effect(() => {
      const key = this.scope.selected()?.id ?? '';
      untracked(() => {
        if (this.loadedFor === null || this.loadedFor === key) return;
        this.badges.set(null);
        this.ensureLoaded();
      });
    });
  }

  private get currentKey(): string {
    return this.scope.selected()?.id ?? '';
  }

  update(badges: OpportunitySidebarBadges): void {
    this.badges.set(badges);
    this.loadedFor = this.currentKey;
  }

  ensureLoaded(): void {
    if ((this.badges() !== null && this.loadedFor === this.currentKey) || this.fetching) return;
    this.fetching = true;
    this.failed.set(false);
    const key = this.currentKey;
    this.oppService.summary().subscribe({
      next: badges => {
        this.fetching = false;
        // Si el colaborador cambió mientras cargaba, esta respuesta ya no vale: pedir la nueva.
        if (key !== this.currentKey) { this.ensureLoaded(); return; }
        this.badges.set(badges);
        this.loadedFor = key;
      },
      error: () => { this.fetching = false; this.failed.set(true); },
    });
  }
}
