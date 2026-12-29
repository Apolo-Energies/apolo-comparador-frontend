import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, map, of, switchMap, tap } from 'rxjs';
import { CollaboratorReviewsService } from '../../../../../core/services/collaborator-reviews.service';
import { ReviewDocument } from '../../../../../core/models/collaborator-review.model';
import { saveBlob } from '../../../../../core/helpers/download.utils';
import { PreviewKind, previewKind } from '../collaborator-reviews.helpers';

interface Loaded { blob: Blob; url: string; kind: PreviewKind; }

/**
 * Vista previa de un documento del alta. Los bytes se piden con HttpClient (el interceptor añade el
 * token) y se muestran desde un object URL que se revoca al cambiar de documento o al salir.
 * Imágenes en <img>, PDF en <iframe>; HEIC no lo pinta el navegador: solo se ofrece descargarlo.
 */
@Component({
  selector: 'app-review-document-preview',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  styleUrls: ['../noche-legado.css', '../noche-legado-pg.css'],
  template: `
    @let d = document();
    <div class="pg-in flex h-full flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      <div class="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <div class="min-w-0">
          <p class="truncate text-sm font-semibold text-foreground">{{ d?.label || 'Vista previa' }}</p>
          @if (d?.fileName) { <p class="truncate text-[11px] text-muted-foreground" [title]="d?.fileName">{{ d?.fileName }}</p> }
        </div>
        @if (loaded(); as l) {
          <div class="flex shrink-0 items-center gap-1">
            @if (l.kind === 'pdf' || l.kind === 'image') {
              <a [href]="l.url" target="_blank" rel="noopener" title="Abrir en una pestaña nueva" aria-label="Abrir en una pestaña nueva"
                 class="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent/30 hover:text-foreground">
                <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>
              </a>
            }
            <button type="button" (click)="download()" title="Descargar" aria-label="Descargar documento"
                    class="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent/30 hover:text-foreground">
              <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/></svg>
            </button>
          </div>
        }
      </div>

      <div class="relative flex min-h-[420px] flex-1 items-center justify-center bg-muted/40">
        @if (!d) {
          <p class="px-6 text-center text-sm text-muted-foreground">Selecciona un documento para verlo aquí.</p>
        } @else if (loading()) {
          <div class="flex flex-col items-center gap-3 text-muted-foreground" role="status">
            <svg class="size-6 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" stroke-opacity="0.3"/><path d="M4 12a8 8 0 018-8" stroke="currentColor" stroke-width="3"/></svg>
            <span class="text-xs">Cargando documento…</span>
          </div>
        } @else if (failed()) {
          <div class="flex flex-col items-center gap-3 px-6 text-center">
            <p class="text-sm text-danger">No se pudo cargar el documento.</p>
            <button type="button" class="text-sm font-medium text-primary hover:underline" (click)="retry()">Reintentar</button>
          </div>
        } @else if (loaded(); as l) {
          @switch (l.kind) {
            @case ('image') {
              <img [src]="l.url" [alt]="d.label" class="max-h-[72vh] max-w-full object-contain" />
            }
            @case ('pdf') {
              <iframe [src]="safeUrl()" [title]="'Documento: ' + d.label" class="h-[72vh] w-full border-0 bg-white"></iframe>
            }
            @default {
              <div class="flex max-w-sm flex-col items-center gap-3 px-6 text-center">
                <svg class="size-10 text-muted-foreground opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>
                <p class="text-sm text-muted-foreground">
                  {{ l.kind === 'heic' ? 'Las fotos HEIC (iPhone) no se pueden ver en el navegador.' : 'Este formato no tiene vista previa.' }}
                  Descárgalo para revisarlo.
                </p>
                <button type="button" (click)="download()"
                        class="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-accent/30">
                  <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/></svg>
                  Descargar {{ d.fileName || 'documento' }}
                </button>
              </div>
            }
          }
        }
      </div>
    </div>
  `,
})
export class ReviewDocumentPreview {
  readonly contractId = input.required<string>();
  readonly document = input<ReviewDocument | null>(null);

  private readonly api = inject(CollaboratorReviewsService);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly loaded = signal<Loaded | null>(null);
  protected readonly safeUrl = computed<SafeResourceUrl | null>(() => {
    const l = this.loaded();
    return l ? this.sanitizer.bypassSecurityTrustResourceUrl(l.url) : null;
  });

  private readonly retry$ = signal(0);
  /** Solo se vuelve a pedir si cambia el documento o su fichero (una corrección lo sustituye). */
  private readonly key = computed(() => {
    const d = this.document();
    return d ? `${this.contractId()}|${d.id}|${d.uploadedAt ?? ''}|${this.retry$()}` : null;
  });

  constructor() {
    toObservable(this.key).pipe(
      tap(() => { this.release(); this.failed.set(false); }),
      switchMap(key => {
        const d = this.document();
        if (!key || !d) { this.loading.set(false); return of(null); }
        this.loading.set(true);
        return this.api.file(this.contractId(), d.id).pipe(
          map(res => ({ res, d })),
          catchError(() => { this.failed.set(true); return of(null); }),
        );
      }),
      takeUntilDestroyed(),
    ).subscribe(r => {
      this.loading.set(false);
      const blob = r?.res.body;
      if (!r || !blob) { if (r) this.failed.set(true); return; }
      const contentType = r.d.contentType || r.res.headers.get('content-type') || blob.type;
      this.loaded.set({ blob, url: URL.createObjectURL(blob), kind: previewKind(contentType, r.d.fileName) });
    });

    inject(DestroyRef).onDestroy(() => this.release());
  }

  protected retry(): void {
    this.retry$.update(n => n + 1);
  }

  protected download(): void {
    const l = this.loaded();
    const d = this.document();
    if (l && d) saveBlob(l.blob, d.fileName || `${d.label || 'documento'}`);
  }

  private release(): void {
    const prev = this.loaded();
    if (prev) URL.revokeObjectURL(prev.url);
    this.loaded.set(null);
  }
}
