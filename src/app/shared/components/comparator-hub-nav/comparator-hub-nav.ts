import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { environment } from '../../../../environments/environment';

export type HubTab = 'comparar' | 'sips';
export type HubEnergy = 'luz' | 'gas';

/** Ruta de cada combinación pestaña × suministro (las rutas de siempre: los enlaces existentes siguen valiendo). */
export const COMPARATOR_HUB_ROUTES: Record<HubTab, Record<HubEnergy, string>> = {
  comparar: { luz: '/dashboard/comparator', gas: '/dashboard/comparator/gas' },
  sips:     { luz: '/dashboard/sips',       gas: '/dashboard/sips/gas' },
};

const SUBTITLES: Record<HubTab, string> = {
  comparar: 'Suba la factura del cliente para comparar su tarifa. Cada comparación crea una oportunidad automáticamente.',
  sips:     'Consulte los datos de un punto de suministro: distribuidora, tarifa, potencias y consumos.',
};

/**
 * Cabecera común de Comparador y Consulta SIPS (herramientas separadas, cada una con su
 * entrada en el menú): título de la herramienta y el suministro elegido (Luz / Gas).
 */
@Component({
  selector: 'app-comparator-hub-nav',
  standalone: true,
  imports: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <header class="mb-5">
      <h1 class="flex flex-wrap items-center gap-3 text-[22px] font-semibold leading-tight tracking-[-0.01em] text-foreground">
        {{ tab() === 'sips' ? 'Consulta SIPS' : 'Comparador' }}
        @if (gasAvailable()) {
          <span class="inline-flex items-center gap-1.5 rounded-full py-1 pl-2 pr-3 text-sm font-semibold"
                [class.alta-luz]="energy() === 'luz'" [class.alta-gas]="energy() === 'gas'"
                style="background: var(--tb); color: var(--tc)">
            <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              @if (energy() === 'luz') { <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/> }
              @else { <path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 1.5 1 2 2.5 2 4 1-2 1-5 1-8Z"/> }
            </svg>
            {{ energy() === 'luz' ? 'Luz' : 'Gas' }}
          </span>
        }
      </h1>
      <p class="mt-1 text-sm text-muted-foreground">{{ subtitle() }}</p>

    </header>
  `,
})
export class ComparatorHubNavComponent {
  readonly tab = input.required<HubTab>();
  readonly energy = input.required<HubEnergy>();

  /** Gas (comparador y SIPS) es exclusivo de Apolo: mismo criterio que el menú. */
  readonly gasAvailable = computed(() => environment.features.userDetail);

  readonly subtitle = computed(() => SUBTITLES[this.tab()]);

}
