import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { TablistDirective } from '../tablist/tablist';

export interface TabOption { value: string; label: string; }

/**
 * Pestañas subrayadas del catálogo (.pg-tabs de src/styles/portal.css) con teclado WAI-ARIA
 * (flechas, Inicio y Fin; ver TablistDirective).
 */
@Component({
  selector: 'app-tabs',
  imports: [TablistDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="pg-tabs" role="tablist" appTablist [attr.aria-label]="ariaLabel()">
      @for (t of tabs(); track t.value) {
        <button type="button" role="tab" [class.is-on]="value() === t.value"
          [attr.aria-selected]="value() === t.value" [tabindex]="value() === t.value ? 0 : -1"
          (click)="value.set(t.value)">{{ t.label }}</button>
      }
    </div>
  `,
})
export class TabsComponent {
  readonly tabs = input.required<readonly TabOption[]>();
  readonly value = model.required<string>();
  readonly ariaLabel = input<string | null>(null);
}
