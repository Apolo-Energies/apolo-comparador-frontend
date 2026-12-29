import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ToolKey } from '../../../layout/nav-icons';
import { SectionIconComponent } from '../section-icon/section-icon';

/** Título de pantalla + subtítulo + acciones (`<div actions>…</div>`); con `icon`, el icono de la sección. */
@Component({
  selector: 'app-page-header',
  standalone: true,
  imports: [SectionIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <header class="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div class="flex min-w-0 items-start gap-3">
        @if (icon(); as ic) { <app-section-icon [tool]="ic" class="mt-0.5" /> }
        <div class="min-w-0">
        <h1 class="text-[22px] font-semibold leading-tight tracking-[-0.01em] text-foreground text-balance">{{ title() }}</h1>
        @if (subtitle()) { <p class="mt-1 max-w-[70ch] text-sm text-muted-foreground">{{ subtitle() }}</p> }
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2"><ng-content select="[actions]" /></div>
    </header>
  `,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string | null | undefined>(null);
  /** Icono de la sección (el del menú lateral) sobre el degradado de marca. */
  readonly icon = input<ToolKey | null>(null);
}
