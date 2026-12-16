import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Significado de la píldora. Los colores salen de los tokens --tone-* de styles.css (blanco y negro). */
export type PillTone = 'success' | 'warning' | 'danger' | 'info' | 'violet' | 'orange' | 'neutral';
/** Marca delante del texto: punto (estado), anillo (pendiente), check (hecho), alerta, ninguna. */
export type PillMark = 'dot' | 'ring' | 'check' | 'alert' | 'none';

/**
 * Píldora de estado reutilizable.
 *   <app-pill tone="success" mark="check">Firmado</app-pill>
 * El texto siempre acompaña al color (no se comunica solo con color).
 */
@Component({
  selector: 'app-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'hostClass()' },
  template: `
    @switch (mark()) {
      @case ('dot')   { <span class="ui-pill__dot" aria-hidden="true"></span> }
      @case ('ring')  { <span class="ui-ring-dot" aria-hidden="true"></span> }
      @case ('check') { <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg> }
      @case ('alert') { <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 7v6M12 17h.01"/></svg> }
    }
    <ng-content />
  `,
})
export class PillComponent {
  readonly tone = input<PillTone>('neutral');
  readonly mark = input<PillMark>('dot');
  readonly hostClass = computed(() => `ui-pill tone-${this.tone()}`);
}

/** Convierte una clase 'tone-x' (p. ej. de estadoCls) en su tono. */
export function toneOf(cls: string | null | undefined): PillTone {
  const t = (cls ?? '').replace(/^tone-/, '');
  return (['success', 'warning', 'danger', 'info', 'violet', 'orange', 'neutral'] as const).find(x => x === t) ?? 'neutral';
}
