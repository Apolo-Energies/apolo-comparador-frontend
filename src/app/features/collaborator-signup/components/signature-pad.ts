import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject, output, signal, viewChild,
} from '@angular/core';

interface Pt { x: number; y: number; t: number; }

function bounds(pts: Pt[]): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  return { minX, maxX, minY, maxY };
}

/**
 * Panel para firmar con el dedo, el ratón o un lápiz. Guarda los trazos (con tiempo)
 * para poder redibujar al cambiar de tamaño y exporta la firma como PNG transparente.
 */
@Component({
  selector: 'app-signature-pad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div #wrap class="relative h-52 select-none overflow-hidden rounded-xl bg-white ring-1 ring-border sm:h-56"
         [class.ring-2]="active()" [class.ring-primary-button]="active()">
      <canvas #cv class="absolute inset-0 size-full touch-none cursor-crosshair"
              role="img" aria-label="Zona de firma"
              (pointerdown)="down($event)" (pointermove)="move($event)"
              (pointerup)="up($event)" (pointercancel)="up($event)" (pointerleave)="up($event)"></canvas>

      <div class="pointer-events-none absolute inset-x-6 bottom-12 border-b border-dashed border-slate-300"></div>
      <span class="pointer-events-none absolute bottom-[3.25rem] left-6 text-lg leading-none text-slate-400">×</span>

      @if (empty()) {
        <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 text-slate-400">
          <svg class="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17c3-1 4-8 7-8s1 7 4 7 3-3 5-3 2 2 2 2"/><path d="M3 21h18"/></svg>
          <span class="text-sm">Firma aquí con el dedo o el ratón</span>
        </div>
      }

      @if (!empty()) {
        <button type="button" class="absolute right-2 top-2 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200"
                (click)="clear()">Borrar</button>
      }
    </div>
  `,
})
export class SignaturePad {
  readonly changed = output<boolean>();

  protected readonly empty = signal(true);
  protected readonly active = signal(false);

  private readonly cv = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  private readonly wrap = viewChild.required<ElementRef<HTMLElement>>('wrap');
  private strokes: Pt[][] = [];
  private current: Pt[] | null = null;
  private size = { w: 0, h: 0 };
  private ctx!: CanvasRenderingContext2D;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.ctx = this.cv().nativeElement.getContext('2d')!;
      this.resize();
      const ro = new ResizeObserver(() => this.resize());
      ro.observe(this.wrap().nativeElement);
      destroyRef.onDestroy(() => ro.disconnect());
    });
  }

  /**
   * Firma como PNG (fondo transparente) recortada a su contenido, o null si está vacía.
   * Lo que se haya salido del recuadro al dibujar no se ve en pantalla y tampoco se exporta.
   */
  toPng(): string | null {
    if (this.strokes.length === 0) return null;
    const pts = this.strokes.flat();
    const pad = 12;
    const { clientWidth: w, clientHeight: h } = this.cv().nativeElement;
    const b = bounds(pts);
    const minX = Math.max(0, b.minX - pad), maxX = Math.min(w, b.maxX + pad);
    const minY = Math.max(0, b.minY - pad), maxY = Math.min(h, b.maxY + pad);
    if (maxX <= minX || maxY <= minY) return null;
    const scale = 2;
    const out = document.createElement('canvas');
    out.width = Math.ceil((maxX - minX) * scale);
    out.height = Math.ceil((maxY - minY) * scale);
    const c = out.getContext('2d')!;
    c.scale(scale, scale);
    c.translate(-minX, -minY);
    this.paint(c, '#0b1b3a');
    return out.toDataURL('image/png');
  }

  /** Número de trazos y duración total; se envía como evidencia junto a la imagen. */
  stats(): { strokes: number; points: number; durationMs: number } {
    const pts = this.strokes.flat();
    return {
      strokes: this.strokes.length,
      points: pts.length,
      durationMs: pts.length ? pts[pts.length - 1].t - pts[0].t : 0,
    };
  }

  clear(): void {
    this.strokes = [];
    this.redraw();
    this.setEmpty(true);
  }

  protected down(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    this.cv().nativeElement.setPointerCapture(e.pointerId);
    this.active.set(true);
    this.current = [this.point(e)];
    this.strokes.push(this.current);
    this.redraw();
  }

  protected move(e: PointerEvent): void {
    if (!this.current) return;
    e.preventDefault();
    const events = e.getCoalescedEvents?.() ?? [e];
    for (const ce of events) this.current.push(this.point(ce));
    this.redraw();
  }

  protected up(e: PointerEvent): void {
    if (!this.current) return;
    this.cv().nativeElement.releasePointerCapture?.(e.pointerId);
    this.active.set(false);
    // Un simple toque no cuenta como firma.
    if (this.current.length < 3) this.strokes.pop();
    this.current = null;
    this.redraw();
    this.setEmpty(this.strokes.length === 0);
  }

  private point(e: PointerEvent): Pt {
    const r = this.cv().nativeElement.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: Math.round(e.timeStamp) };
  }

  private setEmpty(v: boolean): void {
    if (this.empty() !== v || !v) this.changed.emit(!v);
    this.empty.set(v);
  }

  private resize(): void {
    const el = this.cv().nativeElement;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    el.width = Math.round(el.clientWidth * dpr);
    el.height = Math.round(el.clientHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.fitStrokes(el.clientWidth, el.clientHeight);
    this.redraw();
  }

  /** Si el panel encoge (p. ej. al girar el móvil), reduce la firma para que siga entera dentro. */
  private fitStrokes(w: number, h: number): void {
    const before = this.size;
    this.size = { w, h };
    if (this.current || this.strokes.length === 0 || w <= 0 || h <= 0 || (w >= before.w && h >= before.h)) return;
    const b = bounds(this.strokes.flat());
    // Solo cuenta lo que se veía: lo que ya estaba fuera del panel sigue fuera.
    const left = Math.max(0, b.minX), top = Math.max(0, b.minY);
    const width = Math.min(before.w, b.maxX) - left, height = Math.min(before.h, b.maxY) - top;
    if (left + width <= w && top + height <= h) return;
    const margin = 8;
    const k = Math.min(1, (w - margin * 2) / Math.max(1, width), (h - margin * 2) / Math.max(1, height));
    const dx = (w - width * k) / 2, dy = (h - height * k) / 2;
    for (const p of this.strokes.flat()) {
      p.x = (p.x - left) * k + dx;
      p.y = (p.y - top) * k + dy;
    }
  }

  private redraw(): void {
    const el = this.cv().nativeElement;
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, el.width, el.height);
    this.ctx.restore();
    this.paint(this.ctx, '#0b1b3a');
  }

  /** Dibuja los trazos con curvas suaves y un grosor que varía ligeramente con la velocidad. */
  private paint(c: CanvasRenderingContext2D, color: string): void {
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const s of this.strokes) {
      if (s.length === 1) {
        c.beginPath(); c.arc(s[0].x, s[0].y, 1.3, 0, Math.PI * 2); c.fill();
        continue;
      }
      for (let i = 1; i < s.length; i++) {
        const a = s[i - 1], b = s[i];
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        const dt = Math.max(1, b.t - a.t);
        const speed = dist / dt;
        c.lineWidth = Math.max(1.4, Math.min(3.2, 3.2 - speed * 0.9));
        c.beginPath();
        if (i === 1) {
          c.moveTo(a.x, a.y);
          c.lineTo((a.x + b.x) / 2, (a.y + b.y) / 2);
        } else {
          const p = s[i - 2];
          c.moveTo((p.x + a.x) / 2, (p.y + a.y) / 2);
          c.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
        }
        c.stroke();
      }
    }
  }
}
