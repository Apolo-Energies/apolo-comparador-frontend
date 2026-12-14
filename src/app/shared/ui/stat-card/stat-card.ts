import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';

export type StatState = 'loading' | 'ok' | 'error' | 'hidden';

/** Iconos de trazo (viewBox 24) para las cifras del portal. */
export type StatIcon =
  | 'activos' | 'firma' | 'tramitar' | 'bajas' | 'estudio'
  | 'euro' | 'impago' | 'incidencia' | 'oportunidad';

/**
 * Cifra con etiqueta. Icono en un chip del color de lo que mide; con `link`, toda la tarjeta
 * navega y el pie dice adónde ("Ver contratos →"), con la flecha que avanza al pasar.
 * Solo presenta: el valor lo calcula la pantalla a partir de un endpoint existente.
 */
@Component({
  selector: 'app-stat-card',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  styles: `
    .stat { --t: var(--tone, var(--color-primary)); background: var(--color-card); }
    .stat-chip { color: var(--t); background: color-mix(in srgb, var(--t) 18%, var(--color-card)); }
    .stat-link { transition: border-color 160ms ease-out, translate 160ms ease-out, box-shadow 160ms ease-out; }
    .stat-link:hover, .stat-link:focus-visible {
      border-color: color-mix(in srgb, var(--t) 50%, var(--color-border));
      box-shadow: 0 12px 28px -18px rgba(0, 0, 0, 0.45);
    }
    .stat-link:hover { translate: 0 -2px; }
    .stat-cta { color: var(--color-primary); }
    .stat-track { background: color-mix(in srgb, var(--t) 14%, var(--color-muted)); }
    .stat-fill { background: var(--t); min-width: 3px; transition: width 600ms cubic-bezier(0.16, 1, 0.3, 1); }
    @starting-style { .stat-fill { width: 0 !important; } }
    @media (prefers-reduced-motion: reduce) { .stat-fill { transition: none; } }
    .stat-go { color: var(--t); opacity: 0; translate: -3px 3px; transition: opacity 160ms ease-out, translate 160ms ease-out; }
    .stat-link:hover .stat-go, .stat-link:focus-visible .stat-go { opacity: 1; translate: 0 0; }
    .stat-cta svg { transition: translate 160ms ease-out; }
    .stat-link:hover .stat-cta svg, .stat-link:focus-visible .stat-cta svg { translate: 3px 0; }
    @media (prefers-reduced-motion: reduce) {
      .stat-link:hover { translate: none; }
      .stat-link:hover .stat-cta svg, .stat-link:focus-visible .stat-cta svg { translate: none; }
    }
  `,
  template: `
    @if (state() !== 'hidden') {
      @if (link() && state() === 'ok') {
        <a [routerLink]="link()" [queryParams]="queryParams()" [style.--tone]="tone()"
           class="stat stat-link relative flex h-full flex-col rounded-xl border border-border px-4 pb-3 pt-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          <ng-container [ngTemplateOutlet]="body" />
          @if (cta()) {
            <span class="min-h-3 flex-1" aria-hidden="true"></span>
            <span class="stat-cta flex items-center justify-between gap-2 border-t border-border pt-2.5 text-[12.5px] font-medium">
              {{ cta() }}
              <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
            </span>
          } @else {
            <!-- Sin pie: la flecha de la esquina insinúa que toda la tarjeta lleva al detalle. -->
            <svg class="stat-go absolute right-4 top-4 size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>
          }
        </a>
      } @else {
        <div class="stat flex h-full flex-col rounded-xl border border-border px-4 pb-4 pt-4" [style.--tone]="tone()">
          <ng-container [ngTemplateOutlet]="body" />
        </div>
      }
    }

    <ng-template #body>
      <p class="flex items-center gap-2.5 text-[13px] font-medium text-muted-foreground">
        @if (icon(); as ic) {
          <span class="stat-chip flex size-7 shrink-0 items-center justify-center rounded-lg" aria-hidden="true">
            <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              @switch (ic) {
                @case ('activos')     { <circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/> }
                @case ('firma')       { <path d="M15.5 4.5l4 4L9 19H5v-4z"/><path d="M13 7l4 4"/> }
                @case ('tramitar')    { <circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/> }
                @case ('bajas')       { <circle cx="12" cy="12" r="9"/><path d="M8.5 12h7"/> }
                @case ('estudio')     { <circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/> }
                @case ('euro')        { <path d="M17 6.5A7 7 0 1 0 17 17.5"/><path d="M4 10h9M4 14h9"/> }
                @case ('impago')      { <rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/> }
                @case ('incidencia')  { <path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.5v.01"/> }
                @case ('oportunidad') { <circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="0.6"/> }
              }
            </svg>
          </span>
        }
        <span class="min-w-0 truncate">{{ label() }}</span>
      </p>
      @switch (state()) {
        @case ('loading') {
          <div class="mt-4 h-8 w-24 animate-pulse rounded bg-muted" aria-label="Cargando"></div>
          <div class="mt-2.5 h-3 w-32 animate-pulse rounded bg-muted"></div>
        }
        @case ('error') {
          <p class="mt-3 text-sm text-danger">No se pudo cargar</p>
          <button type="button" (click)="retry.emit(); $event.preventDefault()"
                  class="mt-1 self-start text-xs font-medium text-primary underline-offset-4 hover:underline">
            Reintentar
          </button>
        }
        @default {
          <p class="mt-3 text-[26px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground">
            {{ value() ?? '—' }}
          </p>
          @if (share() != null) {
            <!-- Qué parte del total representa: barra del color de lo que mide + el %. -->
            <div class="stat-track mt-3 h-1.5 overflow-hidden rounded-full" role="presentation">
              <div class="stat-fill h-full rounded-full" [style.width.%]="share()"></div>
            </div>
            <p class="mt-1.5 text-[12.5px] leading-snug text-muted-foreground">
              <span class="font-medium tabular-nums text-foreground">{{ shareText() }} %</span> {{ shareOf() }}
            </p>
          } @else if (hint()) { <p class="mt-1.5 text-[12.5px] leading-snug text-muted-foreground">{{ hint() }}</p> }
        }
      }
    </ng-template>
  `,
})
export class StatCardComponent {
  readonly label = input.required<string>();
  readonly value = input<string | number | null>(null);
  readonly hint = input<string | null | undefined>(null);
  readonly link = input<string | null | undefined>(null);
  readonly queryParams = input<Record<string, string> | null | undefined>(null);
  readonly state = input<StatState>('ok');
  /** Color de lo que mide (chip del icono y borde al pasar). */
  readonly tone = input<string | null>(null);
  readonly icon = input<StatIcon | null>(null);
  /** Texto del pie cuando la tarjeta enlaza: dice adónde lleva. Vacío = sin pie (flecha en la esquina). */
  readonly cta = input<string>('Ver detalle');
  /** Porcentaje (0–100) que representa sobre un total: muestra la barra en lugar de `hint`. */
  readonly share = input<number | null>(null);
  /** Texto tras el %: "de la cartera". */
  readonly shareOf = input<string>('del total');
  readonly retry = output<void>();

  shareText(): string {
    const v = this.share() ?? 0;
    return v > 0 && v < 1 ? '<1' : String(Math.round(v)).replace('.', ',');
  }
}
