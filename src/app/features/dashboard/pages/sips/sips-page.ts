import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AlertService, ComboboxComponent } from '@apolo-energies/ui';
import { AuthService } from '@apolo-energies/auth';
import { SipsService } from '../../../../core/services/sips.service';
import { UserService } from '../../../../core/services/user.service';
import { environment } from '../../../../../environments/environment';
import { GlobalLoadingService } from '../../../../core/services/global-loading.service';
import { getUserRoles } from '../../../../core/helpers/auth.utils';
import { SipsRecipientController } from './sips-recipient.controller';
import { SipsConsumo, SipsPs } from '../../../../core/models/sips.model';
import { getMonthlyStackedChartData, MonthlyRowDatum } from '../../../../shared/utils/chart.utils';
import { buildPeriodSummary, buildPowerData, buildTrend, parseCupsInput } from './sips-page.helpers';
import { SipsChartComponent, SipsSerie } from '../../../../shared/ui/charts/sips-chart';
import { saveBlob } from '../../../../core/helpers/download.utils';
import { fmtInt, nfUpTo2 } from '../../../../core/helpers/format';

// A partir de acá el backend genera el Excel en segundo plano y lo manda por correo.
const MULTI_EXCEL_EMAIL_THRESHOLD = 30;

@Component({
  selector: 'app-sips-page',
  standalone: true,
  imports: [ComboboxComponent, RouterLink, SipsChartComponent],
  templateUrl: './sips-page.html',
  styleUrl: './sips-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SipsPageComponent {
  private readonly sipsService  = inject(SipsService);
  private readonly router       = inject(Router);
  private readonly globalLoading = inject(GlobalLoadingService);
  private readonly auth         = inject(AuthService);
  private readonly alertService = inject(AlertService);
  private readonly userService  = inject(UserService);

  readonly isApolo = environment.features.userDetail;
  readonly isMaster = computed(() => getUserRoles(this.auth.currentUser()).includes('Master'));

  private readonly recipient = new SipsRecipientController({ userService: this.userService });
  readonly usersLoading    = this.recipient.usersLoading;
  readonly usersAsOptions  = this.recipient.usersAsOptions;
  readonly recipientUserId = this.recipient.recipientUserId;
  readonly recipientEmail  = this.recipient.recipientEmail;

  constructor() {
    if (this.isMaster()) this.recipient.loadUsers();
    // ?cups= (p. ej. desde un contrato) deja el CUPS escrito, listo para consultar.
    const fromLink = inject(ActivatedRoute).snapshot.queryParamMap.get('cups');
    if (fromLink) this.cups.set(fromLink.trim().toUpperCase());
  }

  onRecipientChange(value: string | number): void {
    this.recipient.onRecipientChange(value);
  }

  readonly cups = signal('');
  readonly loading = signal(false);
  readonly exporting = signal(false);
  readonly error = signal<string | null>(null);

  readonly parsedCups = computed(() => parseCupsInput(this.cups()));

  readonly validCount = computed(() => this.parsedCups().valid.length);
  readonly invalidCount = computed(() => this.parsedCups().invalid);
  readonly isSingle = computed(() => this.validCount() === 1);
  readonly isMulti = computed(() => this.validCount() > 1);
  readonly isOverEmailThreshold = computed(() => this.validCount() > MULTI_EXCEL_EMAIL_THRESHOLD);

  // Solo aplica a Master: por encima del umbral, el envío va por correo — hay que elegir a quién.
  readonly needsRecipientEmail = computed(() =>
    this.isMaster() && this.isOverEmailThreshold() && !this.recipientEmail()
  );

  private readonly rawPs = signal<SipsPs | null>(null);
  private readonly rawConsumos = signal<SipsConsumo[]>([]);

  readonly ps = this.rawPs.asReadonly();

  private readonly periodSummary = computed(() => buildPeriodSummary(this.rawConsumos()));
  readonly trend = computed(() => buildTrend(this.rawConsumos()));
  /** Últimos 12 meses, apilados por periodo. */
  readonly monthlyRows = computed<MonthlyRowDatum[]>(() => getMonthlyStackedChartData(this.rawConsumos()));
  readonly powerData = computed(() => {
    const ps = this.rawPs();
    return ps ? buildPowerData(ps) : [];
  });

  // ── Cifras del resultado ──
  readonly anual = computed(() => this.periodSummary().totalFormatted);
  readonly meses = computed(() => Math.min(12, this.monthlyRows().length));
  readonly media = computed(() => (this.meses() ? this.anual() / this.meses() : 0));
  readonly mesLabels = computed(() => this.monthlyRows().map(r => r.month));
  readonly series = computed<SipsSerie[]>(() => (['P1', 'P2', 'P3', 'P4', 'P5', 'P6'] as const)
    .map(k => ({ label: k, values: this.monthlyRows().map(r => r[k] ?? 0) }))
    .filter(s => s.values.some(v => v > 0)));
  readonly perLabels = computed(() => this.periodSummary().periods.map(d => d.label));
  readonly perValues = computed(() => this.periodSummary().periods.map(d => d.value));
  readonly perRows = computed(() => {
    const t = this.anual() || 1;
    return this.periodSummary().periods.map(d => ({ ...d, pct: Math.round((d.value / t) * 100) }));
  });
  readonly powRows = computed(() => {
    const d = this.powerData();
    const m = Math.max(...d.map(x => x.value), 0) || 1;
    return d.map(x => ({ ...x, pct: Math.round((x.value / m) * 100) }));
  });
  readonly potMax = computed(() => {
    const w = this.rawPs()?.potenciaMaximaBIEW;
    return w ? `${this.nf2.format(w / 1000)} kW` : '—';
  });

  private readonly nf2 = nfUpTo2;
  fmtN(v: number): string { return fmtInt(v); }
  fmtKw(v: number | null | undefined): string { return v ? `${this.nf2.format(v)} kW` : '—'; }

  /** Enter consulta si hay un solo CUPS; con varios deja escribir otra línea. Respeta el IME. */
  onCupsEnter(ev: Event): void {
    const e = ev as KeyboardEvent;
    if (e.shiftKey || e.isComposing || e.keyCode === 229 || !this.isSingle()) return;
    e.preventDefault();
    this.onConsultar();
  }

  onCupsInput(el: HTMLTextAreaElement): void {
    this.cups.set(el.value);
    // field-sizing: content (CSS, .cups-field) ajusta el alto solo; este cálculo es el
    // respaldo para navegadores sin soporte.
    if (typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content')) return;
    // Auto-grow: shrink first to let scrollHeight recalc, then size to content.
    el.style.height = 'auto';
    const overflowing = el.scrollHeight > 240;
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
    // Scrollbar solo cuando hace falta — si no, se ve el borde limpio de siempre.
    el.style.overflowY = overflowing ? 'auto' : 'hidden';
  }

  onConsultar(): void {
    const valid = this.parsedCups().valid;
    if (valid.length !== 1) return;
    const cups = valid[0];

    this.loading.set(true);
    this.globalLoading.start();
    this.error.set(null);

    this.sipsService.getByCups(cups).subscribe({
      next: ({ ps, consumos }) => {
        if (!ps) {
          this.error.set('No se encontraron datos SIPS para el CUPS indicado. Puede que no esté registrado o que el sufijo sea distinto.');
          this.rawPs.set(null);
          this.rawConsumos.set([]);
        } else {
          this.rawPs.set(ps);
          this.rawConsumos.set(consumos);
          this.error.set(null);
        }
        this.loading.set(false);
        this.globalLoading.stop();
      },
      error: () => {
        this.error.set('Error al consultar el CUPS. Inténtalo de nuevo.');
        this.rawPs.set(null);
        this.rawConsumos.set([]);
        this.loading.set(false);
        this.globalLoading.stop();
      },
    });
  }

  onExportClick(): void {
    const valid = this.parsedCups().valid;
    if (valid.length === 0) return;
    if (valid.length === 1) {
      this.exportSingle(valid[0]);
    } else {
      this.exportMulti(valid);
    }
  }

  onExport(): void {
    // Excel del CUPS ya consultado.
    const ps = this.rawPs();
    if (ps?.cups) this.exportSingle(ps.cups);
  }

  private exportSingle(cups: string): void {
    this.exporting.set(true);
    this.globalLoading.start();
    this.error.set(null);
    this.sipsService.downloadExcel(cups).subscribe({
      next: (blob) => {
        this.triggerDownload(blob, `sips-${cups}.xlsx`);
        this.exporting.set(false);
        this.globalLoading.stop();
      },
      error: () => {
        this.error.set('No se pudo generar el Excel');
        this.exporting.set(false);
        this.globalLoading.stop();
      },
    });
  }

  private exportMulti(cups: string[]): void {
    this.exporting.set(true);
    this.globalLoading.start();
    this.error.set(null);
    const recipientEmail = this.isMaster() ? this.recipientEmail().trim() || undefined : undefined;
    this.sipsService.downloadMultiExcel(cups, recipientEmail).subscribe({
      next: (response) => {
        this.exporting.set(false);
        this.globalLoading.stop();
        if (response.status === 202) {
          response.body?.text().then(text => {
            const message = JSON.parse(text)?.message ?? 'Se está generando en segundo plano, te llegará por correo.';
            this.alertService.show(message, 'info');
          });
          return;
        }
        if (response.body) {
          const stamp = new Date().toISOString().slice(0, 10);
          this.triggerDownload(response.body, `multicups-${stamp}.xlsx`);
        }
      },
      error: () => {
        this.error.set('No se pudo generar el Excel multi-CUPS');
        this.exporting.set(false);
        this.globalLoading.stop();
      },
    });
  }

  private triggerDownload(blob: Blob, filename: string): void {
    saveBlob(blob, filename);
  }

  onComparativa(): void {
    const ps = this.rawPs();
    if (!ps) return;
    this.router.navigate(['/dashboard/comparator'], {
      queryParams: { cups: ps.cups },
    });
  }

  onClear(): void {
    this.cups.set('');
    this.rawPs.set(null);
    this.rawConsumos.set([]);
    this.error.set(null);
  }
}
