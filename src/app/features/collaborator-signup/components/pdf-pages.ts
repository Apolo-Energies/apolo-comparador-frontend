import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input, output, signal, viewChild,
} from '@angular/core';

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Muestra un PDF dentro de un contenedor con scroll. Reserva el hueco de cada página
 * con su proporción real y solo la dibuja (pdf.js → imagen) cuando se acerca a la vista,
 * así un contrato largo abre al instante y no se come la memoria del móvil.
 * Informa del progreso de lectura y de cuándo se ha llegado al final.
 */
@Component({
  selector: 'app-pdf-pages',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="relative overflow-hidden rounded-xl bg-muted/70 ring-1 ring-border">
      <div class="absolute inset-x-0 top-0 z-10 h-1">
        <div class="h-full bg-primary-button transition-[width] duration-150" [style.width.%]="progress() * 100"></div>
      </div>

      <div #scroller class="h-[62dvh] overflow-y-auto overscroll-contain px-3 py-4 sm:h-[72vh] sm:px-6 sm:py-6"
           tabindex="0" role="document" [attr.aria-label]="label()" (scroll)="onScroll()">
        @if (error()) {
          <div class="flex h-full items-center justify-center text-center text-sm text-muted-foreground">
            No hemos podido mostrar el documento. Puedes descargarlo para leerlo.
          </div>
        } @else if (ratios().length === 0) {
          <div class="mx-auto max-w-[820px] space-y-4">
            <div class="aspect-[1/1.414] w-full animate-pulse rounded-md bg-card"></div>
          </div>
        } @else {
          <div class="mx-auto max-w-[820px] space-y-4">
            @for (r of ratios(); track $index) {
              <div class="page relative w-full overflow-hidden rounded-sm bg-white shadow-[0_2px_14px_rgba(0,0,0,0.35)]"
                   [style.aspect-ratio]="r" [attr.data-page]="$index + 1">
                @if (srcs()[$index]; as src) {
                  <img [src]="src" [alt]="'Página ' + ($index + 1)" class="block size-full" />
                } @else {
                  <div class="absolute inset-0 flex items-center justify-center">
                    <span class="su-spinner text-slate-300"></span>
                  </div>
                }
              </div>
            }
            <div class="flex items-center justify-center gap-2 py-3 text-xs text-muted-foreground">
              <span class="h-px w-10 bg-border"></span> Fin del documento <span class="h-px w-10 bg-border"></span>
            </div>
          </div>
        }
      </div>

      @if (ratios().length > 0) {
        <div class="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-background/85 px-3 py-1 text-xs tabular-nums text-foreground ring-1 ring-border backdrop-blur">
          Página {{ current() }} de {{ ratios().length }}
        </div>
      }
    </div>
  `,
})
export class PdfPages {
  readonly pdf = input.required<Blob>();
  readonly label = input('Documento');
  readonly reachedEnd = output<void>();
  readonly loaded = output<number>();

  /** Proporción ancho/alto de cada página (reserva el hueco antes de dibujarla). */
  protected readonly ratios = signal<number[]>([]);
  protected readonly srcs = signal<(string | null)[]>([]);
  protected readonly current = signal(1);
  protected readonly progress = signal(0);
  protected readonly error = signal(false);

  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private doc: any = null;
  private observer: IntersectionObserver | null = null;
  private rendering = new Set<number>();
  private urls: string[] = [];
  private endNotified = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cleanup());
    effect(() => { void this.open(this.pdf()); });
  }

  private async open(blob: Blob): Promise<void> {
    this.cleanup();
    this.ratios.set([]);
    this.srcs.set([]);
    this.error.set(false);
    this.endNotified = false;
    try {
      const pdfjs = await import('pdfjs-dist') as any;
      pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      this.doc = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
      const n: number = this.doc.numPages;

      // La mayoría de contratos tienen todas las páginas iguales: se usa la primera como
      // referencia y se corrige cada una al dibujarla.
      const first = (await this.doc.getPage(1)).getViewport({ scale: 1 });
      this.ratios.set(Array(n).fill(first.width / first.height));
      this.srcs.set(Array(n).fill(null));
      this.loaded.emit(n);

      setTimeout(() => this.observe());
    } catch (e) {
      console.error('PDF render failed', e);
      this.error.set(true);
    }
  }

  private observe(): void {
    const root = this.scroller().nativeElement;
    this.observer = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (e.isIntersecting) void this.renderPage(Number((e.target as HTMLElement).dataset['page']));
      }
    }, { root, rootMargin: '1200px 0px' });
    root.querySelectorAll('.page').forEach(el => this.observer!.observe(el));
    // La primera página se dibuja ya, sin esperar al observador.
    void this.renderPage(1);
    this.onScroll();
  }

  private async renderPage(p: number): Promise<void> {
    if (!this.doc || this.rendering.has(p) || this.srcs()[p - 1]) return;
    this.rendering.add(p);
    try {
      const page = await this.doc.getPage(p);
      const base = page.getViewport({ scale: 1 });
      const cssWidth = Math.min(820, this.scroller().nativeElement.clientWidth || 820);
      const scale = (cssWidth * Math.min(window.devicePixelRatio || 1, 2)) / base.width;
      const viewport = page.getViewport({ scale: Math.max(1, scale) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext('2d')!, viewport, canvas }).promise;
      const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.88));
      if (!blob || !this.doc) return;
      const url = URL.createObjectURL(blob);
      this.urls.push(url);
      this.ratios.update(r => { const n = [...r]; n[p - 1] = base.width / base.height; return n; });
      this.srcs.update(s => { const n = [...s]; n[p - 1] = url; return n; });
      page.cleanup?.();
      this.onScroll();
    } catch (e) {
      console.error(`PDF page ${p} failed`, e);
    } finally {
      this.rendering.delete(p);
    }
  }

  protected onScroll(): void {
    const el = this.scroller().nativeElement;
    const max = el.scrollHeight - el.clientHeight;
    const ratio = max <= 0 ? 1 : el.scrollTop / max;
    this.progress.set(Math.min(1, ratio));

    const probe = el.scrollTop + el.clientHeight * 0.4;
    let cur = 1;
    el.querySelectorAll<HTMLElement>('.page').forEach((pg, i) => { if (pg.offsetTop <= probe) cur = i + 1; });
    this.current.set(cur);

    // Solo cuenta como leído si ha llegado al final y la última página está dibujada.
    const n = this.ratios().length;
    if (!this.endNotified && n > 0 && ratio >= 0.97 && this.srcs()[n - 1]) {
      this.endNotified = true;
      this.reachedEnd.emit();
    }
  }

  private cleanup(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.urls.forEach(u => URL.revokeObjectURL(u));
    this.urls = [];
    this.rendering.clear();
    this.doc?.destroy?.();
    this.doc = null;
  }
}
