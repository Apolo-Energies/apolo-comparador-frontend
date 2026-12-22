import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ToolKey } from '../../../layout/nav-icons';

/** Título de pantalla + subtítulo + acciones (`<div actions>…</div>`); con `icon`, el icono de la sección. */
@Component({
  selector: 'app-page-header',
  standalone: true,
  imports: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <header class="pg-head">
      <div class="min-w-0">
        <h1>{{ title() }}</h1>
        @if (subtitle()) { <p>{{ subtitle() }}</p> }
      </div>
      <div class="pg-act"><ng-content select="[actions]" /></div>
    </header>
  `,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string | null | undefined>(null);
  /** Icono de la sección (el del menú lateral) sobre el degradado de marca. */
  readonly icon = input<ToolKey | null>(null);
}
