import { Directive, ElementRef, inject } from '@angular/core';

/**
 * Teclado de una lista de pestañas (patrón WAI-ARIA tabs, la selección sigue al foco):
 * flechas para moverse, Inicio y Fin para ir a la primera y la última. Con
 * aria-orientation="vertical" también valen arriba y abajo.
 * Mueve el foco y hace clic en la pestaña de destino, así cada pantalla conserva su (click).
 *
 *   <div role="tablist" appTablist> <button role="tab" …> … </div>
 */
@Directive({
  selector: '[appTablist]',
  host: { '(keydown)': 'onKey($event)' },
})
export class TablistDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected onKey(e: KeyboardEvent): void {
    const list = this.host.nativeElement;
    const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]'))
      .filter(t => t.closest('[role="tablist"]') === list && !t.hasAttribute('disabled'));
    const n = tabs.length;
    if (!n) return;
    const vertical = list.getAttribute('aria-orientation') === 'vertical';
    const focused = tabs.indexOf(document.activeElement as HTMLElement);
    const i = focused >= 0 ? focused : Math.max(0, tabs.findIndex(t => t.getAttribute('aria-selected') === 'true'));
    const nextKey = e.key === 'ArrowRight' || (vertical && e.key === 'ArrowDown');
    const prevKey = e.key === 'ArrowLeft' || (vertical && e.key === 'ArrowUp');
    const next = nextKey ? (i + 1) % n : prevKey ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    tabs[next].focus();
    if (tabs[next].getAttribute('aria-selected') !== 'true') tabs[next].click();
  }
}
