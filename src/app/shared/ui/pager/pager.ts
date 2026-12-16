import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

const nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);

/**
 * Pie de tabla reutilizable: "1–10 de 7.538", páginas con elipsis y filas por página.
 * Navegación por offset: se puede saltar a cualquier página.
 */
@Component({
  selector: 'app-pager',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="pager" aria-label="Paginación">
      <p class="pager__info" aria-live="polite">
        @if (total() > 0) {
          <span class="pager__strong">{{ from() }}–{{ to() }}</span> de
          <span class="pager__strong">{{ totalFmt() }}</span> {{ noun() }}
        } @else {
          Sin resultados
        }
      </p>

      @if (pages() > 1) {
        <div class="pager__pages">
          <button type="button" class="pager__btn" (click)="go(page() - 1)" [disabled]="page() <= 1" aria-label="Página anterior">
            <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
          </button>
          @for (p of items(); track $index) {
            @if (p === 0) {
              <span class="pager__gap" aria-hidden="true">…</span>
            } @else {
              <button type="button" class="pager__btn pager__num" (click)="go(p)"
                      [attr.aria-current]="p === page() ? 'page' : null" [attr.aria-label]="'Página ' + p">{{ p }}</button>
            }
          }
          <button type="button" class="pager__btn" (click)="go(page() + 1)" [disabled]="page() >= pages()" aria-label="Página siguiente">
            <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
          </button>
        </div>
      } @else {
        <span></span>
      }

      <label class="pager__size">
        <span>Filas</span>
        <select [value]="pageSize()" (change)="pageSizeChange.emit(+$any($event.target).value)">
          @for (n of sizeOptions(); track n) { <option [value]="n" [selected]="n === pageSize()">{{ n }}</option> }
        </select>
      </label>
    </nav>
  `,
  styles: [`
    :host { display: block; }
    .pager {
      display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 1rem;
      padding: 0.625rem 1.25rem; border-top: 1px solid var(--color-border);
      font-size: 0.8125rem; color: var(--color-muted-foreground);
    }
    .pager__info { margin: 0; }
    .pager__strong { color: var(--color-foreground); font-weight: 600; font-variant-numeric: tabular-nums; }
    .pager__pages { display: flex; align-items: center; gap: 0.25rem; }
    .pager__btn {
      display: inline-flex; align-items: center; justify-content: center;
      min-width: 2rem; height: 2rem; padding: 0 0.5rem; border-radius: 0.5rem;
      color: var(--color-foreground); font-weight: 500; font-variant-numeric: tabular-nums;
      transition: background-color 150ms ease-out, color 150ms ease-out; cursor: pointer;
    }
    .pager__btn:hover:not(:disabled):not([aria-current]) { background: var(--color-muted); }
    .pager__btn:disabled { color: var(--color-muted-foreground); opacity: 0.45; cursor: default; }
    .pager__btn[aria-current] { background: color-mix(in srgb, var(--color-primary) 12%, transparent); color: var(--color-primary); font-weight: 600; }
    .pager__btn:focus-visible, .pager__size select:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
    .pager__gap { min-width: 1.5rem; text-align: center; }
    .pager__size { justify-self: end; display: inline-flex; align-items: center; gap: 0.5rem; }
    .pager__size select {
      height: 2rem; padding: 0 1.75rem 0 0.75rem; border-radius: 999px; border: 1px solid var(--color-border);
      background: var(--color-card); color: var(--color-foreground); font-size: 0.8125rem; cursor: pointer;
    }
    @media (forced-colors: active) { .pager__btn[aria-current] { outline: 1px solid CanvasText; } }
    @media (max-width: 767px) {
      .pager { grid-template-columns: 1fr auto; }
      .pager__info { grid-column: 1 / -1; }
      .pager__size { display: none; }
    }
  `],
})
export class PagerComponent {
  readonly page = input.required<number>();
  readonly pageSize = input.required<number>();
  readonly total = input.required<number>();
  readonly sizes = input<number[]>([10, 25, 50, 100]);
  /** Si la pantalla ya calcula sus páginas (p. ej. paginación por 'hay más'), se respetan. */
  readonly totalPages = input<number | null>(null);
  /** Lo que se cuenta: "contratos". */
  readonly noun = input<string>('');
  /** Opciones del selector: incluye el tamaño actual aunque no esté en `sizes` (p. ej. el calculado para que quepa). */
  readonly sizeOptions = computed(() => {
    const s = this.sizes(), n = this.pageSize();
    return s.includes(n) ? s : [...s, n].sort((a, b) => a - b);
  });
  readonly pageChange = output<number>();
  readonly pageSizeChange = output<number>();

  readonly pages = computed(() => Math.max(1, this.totalPages() ?? Math.ceil(this.total() / this.pageSize())));
  readonly from = computed(() => nf.format((this.page() - 1) * this.pageSize() + 1));
  readonly to = computed(() => nf.format(Math.min(this.page() * this.pageSize(), this.total())));
  readonly totalFmt = computed(() => nf.format(this.total()));

  /** Páginas a mostrar; 0 = elipsis. Siempre primera, última y vecinas de la actual. */
  readonly items = computed<number[]>(() => {
    const n = this.pages(), p = this.page();
    if (n <= 7) return Array.from({ length: n }, (_, i) => i + 1);
    const set = new Set([1, n, p - 1, p, p + 1].filter(x => x >= 1 && x <= n));
    if (p <= 3) [2, 3, 4].forEach(x => set.add(x));
    if (p >= n - 2) [n - 3, n - 2, n - 1].forEach(x => set.add(x));
    const sorted = [...set].sort((a, b) => a - b);
    const out: number[] = [];
    sorted.forEach((x, i) => { if (i && x - sorted[i - 1] > 1) out.push(0); out.push(x); });
    return out;
  });

  go(p: number): void {
    if (p >= 1 && p <= this.pages() && p !== this.page()) this.pageChange.emit(p);
  }
}
