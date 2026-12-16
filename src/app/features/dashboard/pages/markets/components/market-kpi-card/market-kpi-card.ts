import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MarketSpot } from '../../../../../../core/models/market-data.model';
import { ThemeService } from '../../../../../../core/services/theme.service';

const num2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const dayMonth = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });

/**
 * Cotización spot de un mercado. La cifra manda; la variación va en neutro (que el precio
 * suba no es "bueno" ni "malo": verde/rojo se reservan para estados), con flecha y la fecha
 * con la que se compara. Sin dato anterior no se muestra variación.
 */
@Component({
  selector: 'app-market-kpi-card',
  standalone: true,
  templateUrl: './market-kpi-card.html',
  styles: `
    .mkt-key { width: 0.625rem; height: 0.625rem; border-radius: 3px; background: var(--series); flex-shrink: 0; }
    .mkt-delta { background: var(--color-muted); color: var(--color-foreground); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketKpiCardComponent {
  readonly label = input.required<string>();
  readonly subtitle = input.required<string>();
  readonly currentLabel = input<string>('Último precio · hoy');
  readonly spot = input.required<MarketSpot | null>();
  readonly loading = input<boolean>(false);
  /** Color del mercado (el mismo que su gráfica), en tema blanco y negro. */
  readonly color = input<string>('#64748b');
  readonly colorDark = input<string | null>(null);

  private readonly theme = inject(ThemeService);
  readonly seriesColor = computed(() => this.theme.portalDark() ? (this.colorDark() ?? this.color()) : this.color());

  readonly hasData = computed(() => {
    const spot = this.spot();
    return !!spot && spot.currentValue > 0;
  });

  readonly value = computed(() => num2.format(this.spot()?.currentValue ?? 0));

  readonly delta = computed(() => {
    const s = this.spot();
    if (!s || s.changePercent == null || s.previousValue == null) return null;
    const dir: 'up' | 'down' | 'flat' = s.changePercent > 0 ? 'up' : s.changePercent < 0 ? 'down' : 'flat';
    return { dir, text: `${pct1.format(s.changePercent)} %`, since: this.dm(s.previousDate) };
  });

  readonly previous = computed(() => {
    const s = this.spot();
    if (!s || s.previousValue == null) return null;
    return { value: num2.format(s.previousValue), date: this.dm(s.previousDate) };
  });

  private dm(iso: string | null | undefined): string {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : dayMonth.format(d).replace('.', '');
  }
}
