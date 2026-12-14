import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { TOOL_ICONS, ToolKey } from '../../../layout/nav-icons';

/**
 * Icono de la sección junto al título de cada pantalla: el mismo icono que el menú lateral,
 * en blanco sobre el degradado azul del banner del Panel de control. Da identidad de marca
 * a cada sección sin ocupar alto (32 px, a la altura del título).
 * Uso: <app-section-icon tool="contratos" />
 */
@Component({
  selector: 'app-section-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'section-icon', 'aria-hidden': 'true' },
  styles: `
    :host {
      display: inline-grid; place-items: center; flex-shrink: 0;
      width: 2.25rem; height: 2.25rem; border-radius: 0.625rem;
      color: #fff;
      background:
        radial-gradient(90% 120% at 100% 0%, rgba(18, 175, 240, 0.6), transparent 65%),
        linear-gradient(135deg, #052338 0%, #07507a 55%, #0a6fa3 100%);
      box-shadow: 0 6px 14px -8px rgba(7, 80, 122, 0.9), inset 0 0 0 1px rgba(255, 255, 255, 0.08);
    }
    svg { width: 1.125rem; height: 1.125rem; }
    @media (forced-colors: active) { :host { border: 1px solid CanvasText; } }
  `,
  template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
         stroke-linecap="round" stroke-linejoin="round" [innerHTML]="paths()"></svg>
  `,
})
export class SectionIconComponent {
  readonly tool = input.required<ToolKey>();
  private readonly sanitizer = inject(DomSanitizer);
  // Contenido fijo del propio código (nav-icons.ts), no datos de usuario.
  protected readonly paths = computed(() => this.sanitizer.bypassSecurityTrustHtml(TOOL_ICONS[this.tool()].content));
}
