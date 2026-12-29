import { Directive, ElementRef, inject, input, output } from '@angular/core';

/**
 * Cierre de un desplegable (menú, calendario, panel de filtros) con «light dismiss»:
 * clic fuera del contenedor o Escape. Con Escape devuelve el foco al botón que lo abre
 * (el elemento con aria-expanded dentro del contenedor).
 *
 *   <div class="nt-pop" [appPopover]="open()" (dismiss)="open.set(false)">
 *     <button [attr.aria-expanded]="open()" (click)="open.set(!open())">…</button>
 *     @if (open()) { <div>…</div> }
 *   </div>
 *
 * Solo escucha cuando está abierto: varios desplegables en la misma pantalla no se pisan.
 */
@Directive({
  selector: '[appPopover]',
  host: { '(document:click)': 'onDocClick($event)', '(document:keydown.escape)': 'onEscape()' },
})
export class PopoverDirective {
  readonly open = input(false, { alias: 'appPopover' });
  readonly dismiss = output<void>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected onDocClick(e: MouseEvent): void {
    if (!this.open()) return;
    const t = e.target as Node | null;
    // Un clic en algo que el propio clic quitó del DOM (opción del menú) ya cerró el menú.
    if (t && t.isConnected && this.host.nativeElement.contains(t)) return;
    if (t && !t.isConnected) return;
    this.dismiss.emit();
  }

  protected onEscape(): void {
    if (!this.open()) return;
    this.dismiss.emit();
    this.host.nativeElement.querySelector<HTMLElement>('[aria-expanded]')?.focus();
  }
}
