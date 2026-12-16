import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Tipo de suministro reutilizable: Luz (azul eléctrico, rayo) o Gas (naranja llama, llama).
 * Ancho fijo para que lo que va al lado quede alineado entre filas.
 *   <app-energy-pill [tipo]="row.TipoEnergia" />
 */
@Component({
  selector: 'app-energy-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'hostClass()' },
  template: `
    @switch (kind()) {
      @case ('luz') {
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>
        Luz
      }
      @case ('gas') {
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 1.5 1 2 2.5 2 4 1-2 1-5 1-8Z"/></svg>
        Gas
      }
      @default { <span aria-hidden="true">—</span><span class="sr-only">Sin tipo</span> }
    }
  `,
})
export class EnergyPillComponent {
  readonly tipo = input<string | null | undefined>(null);
  readonly kind = computed(() => {
    const t = (this.tipo() ?? '').toLowerCase();
    return t === 'luz' || t === 'gas' ? t : null;
  });
  readonly hostClass = computed(() =>
    `ui-type ${this.kind() === 'luz' ? 'tone-luz' : this.kind() === 'gas' ? 'tone-gas' : 'tone-neutral'}`);
}
