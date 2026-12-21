import { ChangeDetectionStrategy, Component, computed, inject, isDevMode, signal, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '@apolo-energies/auth';
import { getUserRoles } from '../../../../core/helpers/auth.utils';
import { ComparatorService } from '../../../../core/services/comparator.service';
import { CommissionService } from '../../../../core/services/commission.service';
import { UserService } from '../../../../core/services/user.service';
import { SubUsersService } from '../../../../core/services/sub-users.service';
import { SipsService } from '../../../../core/services/sips.service';
import { ComparatorEntryComponent } from './components/comparator-entry/comparator-entry';
import { ComparatorModalComponent } from './components/comparator-modal/comparator-modal';
import { LoadingOverlayComponent } from '../../../../shared/components/loading-overlay/loading-overlay.component';
import { ComparadorFormValue } from '../../../../core/models/comparator.model';
import { ComparadorCompareEvent, ComparadorDownloadEvent } from './comparator-events.model';
import { ComparadorUser, ComparatorProductsByTariff } from './comparator-ui.model';
import { BrandLoaderComponent } from '../../../../shared/components/brand-loader/brand-loader.component';
import { environment } from '../../../../../environments/environment';
import { ComparisonController } from './comparator-comparison.controller';
import { buildProductsByTariff, shortIsoDate } from './comparator.helpers';

@Component({
  selector: 'app-comparator',
  standalone: true,
  imports: [ComparatorEntryComponent, ComparatorModalComponent, BrandLoaderComponent, LoadingOverlayComponent, RouterLink],
  templateUrl: './comparator-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Comparator {
  private auth              = inject(AuthService);
  private comparatorService = inject(ComparatorService);
  private commissionService = inject(CommissionService);
  private userService       = inject(UserService);
  private subUsersService   = inject(SubUsersService);
  private sipsService       = inject(SipsService);
  private platformId        = inject(PLATFORM_ID);

  // ── state ──────────────────────────────────────────────────────────────────

  readonly isApolo        = environment.clientName === 'apolo';
  readonly gasAvailable   = environment.features.userDetail;

  // Entrada del comparador: «A pantalla» con subida estilo BoardUI (Javi, 16-12-2026).
  readonly usersLoading   = signal(false);
  readonly users          = signal<ComparadorUser[]>([]);
  readonly subUserPoolPct = signal<number | null>(null);

  // ── computed roles ─────────────────────────────────────────────────────────

  readonly currentUser = this.auth.currentUser;

  readonly isMaster = computed(() =>
    getUserRoles(this.currentUser()).includes('Master')
  );

  readonly isReferrer = computed(() => {
    const roles = getUserRoles(this.currentUser());
    return roles.includes('Referenciador') && !roles.includes('Colaborador') && !roles.includes('Colaborador - Referenciador');
  });

  readonly isComercial = computed(() =>
    getUserRoles(this.currentUser()).includes('Comercial')
  );

  // ── static config ──────────────────────────────────────────────────────────

  readonly productsByTariff = computed<ComparatorProductsByTariff>(() =>
    buildProductsByTariff(this.comparatorService.tariffs())
  );

  readonly tariffs      = this.comparatorService.tariffs;
  readonly avgOmiePrice = this.comparatorService.avgOmiePrice;

  // ── comparison flow: compare/OCR/SIPS/form/download ─────────────────────────

  private readonly comparison = new ComparisonController(
    this.comparatorService,
    this.sipsService,
    {
      currentUserId:  () => this.auth.currentUser()?.id,
      isMaster:       () => this.isMaster(),
      isReferrer:     () => this.isReferrer(),
      users:          () => this.users(),
      commission:     () => this.commissionService.commission(),
      subUserPoolPct: () => this.subUserPoolPct(),
    },
  );

  // Signals expuestos por referencia directa (mismo objeto) para no tocar el .html existente.
  readonly loading         = this.comparison.loading;
  readonly downloadingType = this.comparison.downloadingType;
  readonly modalOpen       = this.comparison.modalOpen;
  readonly result         = this.comparison.result;
  readonly ocrResult      = this.comparison.ocrResult;
  readonly fileId         = this.comparison.fileId;
  readonly selectedUserId = this.comparison.selectedUserId;
  readonly comisionBase   = this.comparison.comisionBase;
  readonly sipsAnnualKwh  = this.comparison.sipsAnnualKwh;
  readonly invoiceOmie    = this.comparison.invoiceOmie;

  /** OMIE con el que se precarga el modal: el del período de la factura; si no hay, el de hoy. */
  readonly modalOmiePrice = computed(() => this.invoiceOmie()?.avg ?? this.avgOmiePrice());
  readonly omieHint = computed(() => {
    const o = this.invoiceOmie();
    if (o) {
      const rango = `${shortIsoDate(o.from)} al ${shortIsoDate(o.to)}`;
      return `Media del ${rango}, período de la factura${o.partial ? ' (faltan días en el histórico)' : ''}.`;
    }
    return this.ocrResult() ? 'Sin OMIE del período de la factura: se usa la media de hoy.' : null;
  });

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.comparatorService.loadTariffs();
      const userId = this.auth.currentUser()?.id;
      if (userId) {
        this.subUsersService.getMyCommission().subscribe({
          next: myCommission => {
            this.subUserPoolPct.set(myCommission.percentageOfParentPool);
            this.commissionService.loadForUserOnce(myCommission.parentUserId).subscribe((parentPct: number) => {
              this.commissionService.commission.set(parentPct);
            });
          },
          error: () => {
            // 404 → not a sub-user, load own commission normally
            this.commissionService.loadForUser(String(userId));
          },
        });
      }
      if (this.isMaster()) this.loadUsers();
    }
  }

  // ── handlers ───────────────────────────────────────────────────────────────

  /** Solo en local con ?demo=1 (21-12-2026): factura de ejemplo, sin llamar a la lectura de facturas. */
  readonly demo = isDevMode() && typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');

  onCompare(event: ComparadorCompareEvent): void {
    if (this.demo) { this.demoCompare(); return; }
    this.comparison.onCompare(event);
  }

  onFormChange(form: ComparadorFormValue): void {
    this.comparison.onFormChange(form);
  }

  onDownload(event: ComparadorDownloadEvent): void {
    this.comparison.onDownload(event);
  }

  // ── private ────────────────────────────────────────────────────────────────

  private loadUsers() {
    this.usersLoading.set(true);
    this.userService.getByFilters({ pageSize: 200 }).subscribe({
      next: res => {
        this.users.set(
          res.items.map(u => ({
            id:            u.id,
            name:          u.fullName,
            commissionPct: u.commissions?.find(c => c.isActive)?.commissionType?.percentage ?? null,
          }))
        );
        this.usersLoading.set(false);
      },
      error: () => this.usersLoading.set(false),
    });
  }

  private demoCompare(): void {
    this.comparison.loading.set(true);
    setTimeout(() => {
      this.comparison.ocrResult.set({
        total: 92.4, periodo_facturacion: { numero_dias: 30 },
        cliente: { cups: 'ES0021000000000000AA0F', titular: 'Cliente de ejemplo' },
        contrato: { tarifa: '2.0TD', nombre_comercializadora: 'Comercializadora actual' },
        energia: [
          { p: 1, activa: { kwh: 80, tarifa: 0.21, importe: 16.8 } },
          { p: 2, activa: { kwh: 70, tarifa: 0.17, importe: 11.9 } },
          { p: 3, activa: { kwh: 120, tarifa: 0.13, importe: 15.6 } },
        ],
        potencia: [{ contratada: { kw: 3.45, tarifa: 0.11, importe: 11.4 } }, { contratada: { kw: 3.45, tarifa: 0.04, importe: 4.1 } }],
        totales_electricidad: { energia: { activa: 44.3 }, potencia: { contratada: 15.5 } },
        ie: { base: 59.8, porcentaje: 5.11, importe: 3.06 },
        iva: { base: 76.4, porcentaje: 21, importe: 16.0 },
      } as never);
      this.comparison.loading.set(false);
      this.comparison.modalOpen.set(true);
    }, 1800);
  }
}
