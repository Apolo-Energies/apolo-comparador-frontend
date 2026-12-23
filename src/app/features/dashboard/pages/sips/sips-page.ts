import { ChangeDetectionStrategy, Component, computed, inject, isDevMode, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SipsChartComponent, SIPS_PAL, SipsSerie } from './components/sips-chart/sips-chart';
import { NocheToneService } from '../../../../layout/noche-tone.service';
import { AlertService, ComboboxComponent } from '@apolo-energies/ui';
import { AuthService } from '@apolo-energies/auth';
import { DownloadIcon, SearchIcon, UiIconSource } from '@apolo-energies/icons';
import { SipsService } from '../../../../core/services/sips.service';
import { UserService } from '../../../../core/services/user.service';
import { environment } from '../../../../../environments/environment';
import { GlobalLoadingService } from '../../../../core/services/global-loading.service';
import { getUserRoles } from '../../../../core/helpers/auth.utils';
import { SipsRecipientController } from './sips-recipient.controller';
import { SipsConsumo, SipsPs } from '../../../../core/models/sips.model';
import { getMonthlyStackedChartData, MonthlyRowDatum } from '../../../../shared/utils/chart.utils';
import { buildPeriodSummary, buildPowerData, buildTrend, parseCupsInput } from './sips-page.helpers';

// A partir de acá el backend genera el Excel en segundo plano y lo manda por correo.
const MULTI_EXCEL_EMAIL_THRESHOLD = 30;

@Component({
  selector: 'app-sips-page',
  standalone: true,
  imports: [ComboboxComponent, RouterLink, SipsChartComponent],
  templateUrl: './sips-page.html',
  styleUrl: './sips-page.scss',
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
  }

  onRecipientChange(value: string | number): void {
    this.recipient.onRecipientChange(value);
  }

  //readonly searchIcon: UiIconSource = { type: 'apolo', icon: SearchIcon, size: 16 };
  readonly downloadIcon: UiIconSource = { type: 'apolo', icon: DownloadIcon, size: 16 };
  readonly searchIcon: UiIconSource = { type: 'apolo', icon: SearchIcon, size: 16 };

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

  readonly mappedPs = computed(() => this.rawPs());

  private readonly periodSummary = computed(() => buildPeriodSummary(this.rawConsumos()));

  readonly donutData = computed(() => this.periodSummary().periods);
  readonly donutTotal = computed(() => `${this.periodSummary().totalFormatted.toLocaleString('es-ES')} kWh`);
  readonly trend = computed(() => buildTrend(this.rawConsumos()));

  // aquí ya usas la función nueva con últimos 12 meses
  readonly monthlyRows = computed<MonthlyRowDatum[]>(() =>
    getMonthlyStackedChartData(this.rawConsumos())
  );

  readonly powerData = computed(() => {
    const ps = this.rawPs();
    return ps ? buildPowerData(ps) : [];
  });

  readonly showCharts = computed(() => !!this.rawPs() && this.donutData().length > 0);

  // ── Rediseño (16-12-2026): tres versiones de resultados con selector ──
  readonly ps = this.rawPs.asReadonly();
  private readonly tone = inject(NocheToneService).tone;
  get colors(): string[] { return SIPS_PAL[this.tone()].per; }
  readonly svs = [{ id: '1', l: 'Ficha' }, { id: '2', l: 'Panel' }, { id: '3', l: 'Pestañas' }];
  readonly sv = signal((() => { try { return localStorage.getItem('apolo-sips-v') ?? '1'; } catch { return '1'; } })());
  setSv(v: string): void { this.sv.set(v); try { localStorage.setItem('apolo-sips-v', v); } catch { /* sin almacenamiento */ } }
  readonly tabs = [{ id: 'resumen', l: 'Resumen' }, { id: 'consumo', l: 'Consumo' }, { id: 'potencia', l: 'Potencias' }, { id: 'datos', l: 'Datos' }];
  readonly tab = signal('resumen');
  private readonly nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
  private readonly nf2 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
  fmtN(v: number): string { return this.nf.format(Math.round(v)); }
  fmtKw(v: number | null | undefined): string { return v ? `${this.nf2.format(v)} kW` : '—'; }
  periodIdx(l: string): number { return Math.max(0, Number(l.replace('P', '')) - 1); }
  readonly mesLabels = computed(() => this.monthlyRows().map(r => r.month));
  readonly series = computed<SipsSerie[]>(() => (['P1', 'P2', 'P3', 'P4', 'P5', 'P6'] as const)
    .map(k => ({ label: k, values: this.monthlyRows().map(r => r[k] ?? 0) }))
    .filter(s => s.values.some(v => v > 0)));
  readonly anual = computed(() => this.periodSummary().totalFormatted);
  readonly meses = computed(() => Math.min(12, this.monthlyRows().length));
  readonly media = computed(() => this.meses() ? this.anual() / this.meses() : 0);
  readonly perLabels = computed(() => this.donutData().map(d => d.label));
  readonly perValues = computed(() => this.donutData().map(d => d.value));
  readonly perRows = computed(() => { const t = this.anual() || 1; return this.donutData().map(d => ({ ...d, pct: Math.round(d.value / t * 100) })); });
  readonly powRows = computed(() => { const d = this.powerData(); const m = Math.max(...d.map(x => x.value), 0) || 1; return d.map(x => ({ ...x, pct: Math.round(x.value / m * 100) })); });
  readonly potMax = computed(() => { const w = this.rawPs()?.potenciaMaximaBIEW; return w ? `${this.nf2.format(w / 1000)} kW` : '—'; });

  /** En esta copia local (21-12-2026): un CUPS de ejemplo que no llama a SIPS. ?demo=1 lo abre ya consultado. */
  static readonly DEMO_CUPS = 'ES0021000007824612DD';
  readonly demoOn = isDevMode();
  private readonly _demo = (() => {
    if (!isDevMode() || typeof location === 'undefined' || !new URLSearchParams(location.search).has('demo')) return;
    queueMicrotask(() => { this.cups.set(SipsPageComponent.DEMO_CUPS); this.loadDemo(); });
  })();
  private readonly _fromLink = (() => {
    if (typeof location === 'undefined') return;
    const c = new URLSearchParams(location.search).get('cups');
    if (c) queueMicrotask(() => this.cups.set(c));
  })();
  useDemoCups(): void { this.cups.set(SipsPageComponent.DEMO_CUPS); this.error.set(null); }
  private loadDemo(): void {
    const cups = SipsPageComponent.DEMO_CUPS;
    this.cups.set(cups);
    this.rawPs.set({
      cups, codigoPostalPS: '46100', municipioPS: 'Burjassot', codigoProvinciaPS: '46',
      nombreEmpresaDistribuidora: 'I-DE REDES ELÉCTRICAS INTELIGENTES', codigoTarifaATREnVigor: '2.0TD',
      codigoTensionV: '230', potenciaMaximaBIEW: 6928,
      potenciaContratadaP1: 5.75, potenciaContratadaP2: 5.75, potenciaContratadaP3: 0,
      potenciaContratadaP4: 0, potenciaContratadaP5: 0, potenciaContratadaP6: 0,
    });
    const base = [310, 280, 295, 260, 240, 300, 380, 410, 330, 270, 285, 350, 320, 290];
    this.rawConsumos.set(base.map((k, i) => {
      const d = new Date(2025, i, 1); const f = new Date(2025, i + 1, 0);
      const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
      return { cups, fechaInicio: iso(d), fechaFin: iso(f),
        energiaP1: k * 260, energiaP2: k * 250, energiaP3: k * 490, energiaP4: 0, energiaP5: 0, energiaP6: 0,
        potenciaP1: 0, potenciaP2: 0, potenciaP3: 0, potenciaP4: 0, potenciaP5: 0, potenciaP6: 0 };
    }));
  }
  readonly hasData = computed(() => !!this.rawPs());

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

    if (this.demoOn && cups === SipsPageComponent.DEMO_CUPS) {
      setTimeout(() => { this.loadDemo(); this.loading.set(false); this.globalLoading.stop(); }, 1400);
      return;
    }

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
    // Invocado desde la info-card de un CUPS ya consultado.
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
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  onComparativa(): void {
    const ps = this.rawPs();
    if (!ps) return;
    this.router.navigate(['/dashboard/comparator'], {
      queryParams: { cups: ps.cups },
    });
  }

  onClear(): void {
    this.tab.set('resumen');
    this.cups.set('');
    this.rawPs.set(null);
    this.rawConsumos.set([]);
    this.error.set(null);
  }
}
