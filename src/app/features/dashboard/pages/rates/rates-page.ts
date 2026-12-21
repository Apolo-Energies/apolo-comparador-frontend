import { ChangeDetectionStrategy, Component, computed, inject, signal, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { of, switchMap } from 'rxjs';
import { ProviderService } from '../../../../core/services/provider.service';
import { ComparatorService } from '../../../../core/services/comparator.service';
import { Provider } from '../../../../core/models/provider.model';
import { TabType } from '../../../../core/models/rates.model';
import { LucideAngularModule, Building, Calculator, TrendingUp, Zap } from 'lucide-angular';
import { AlertComponent, ButtonComponent } from '@apolo-energies/ui';
import { DownloadIcon, UiIconSource } from '@apolo-energies/icons';

// Tab components
import { ProviderTabComponent } from './components/provider-tab/provider-tab.component';
import { ProductsTabComponent } from './components/products-tab/products-tab.component';
import { TariffsTabComponent } from './components/tariffs-tab/tariffs-tab.component';
import { OmieDistributionTabComponent } from './components/omie-distribution-tab/omie-distribution-tab.component';
import { BoePowerTabComponent } from './components/boe-power-tab/boe-power-tab.component';
import { environment } from '../../../../../environments/environment';
import { GlobalLoadingService } from '../../../../core/services/global-loading.service';
import { EnergyRouteToggleComponent } from '../../../../shared/components/energy-route-toggle/energy-route-toggle.component';

@Component({
  selector: 'app-rates-page',
  standalone: true,
  imports: [
    LucideAngularModule,
    AlertComponent,
    ButtonComponent,
    ProviderTabComponent,
    ProductsTabComponent,
    TariffsTabComponent,
    OmieDistributionTabComponent,
    BoePowerTabComponent,
    EnergyRouteToggleComponent,
  ],
  templateUrl: './rates-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RatesPageComponent {
  private readonly providerService    = inject(ProviderService);
  private readonly comparatorService  = inject(ComparatorService);
  private readonly platformId         = inject(PLATFORM_ID);
  private readonly globalLoading      = inject(GlobalLoadingService);

  readonly isApolo = environment.features.userDetail;

  // Tab icons
  readonly BuildingIcon = Building;
  readonly CalculatorIcon = Calculator;
  readonly TrendingUpIcon = TrendingUp;
  readonly ZapIcon = Zap;
  readonly downloadIcon: UiIconSource = { type: 'apolo', icon: DownloadIcon, size: 16 };

  readonly loading = signal(true);
  readonly exporting = signal(false);
  readonly error = signal<string | null>(null);
  readonly activeTab = signal<TabType>('provider');

  // Data cargada una sola vez
  readonly providerData = signal<Provider | null>(null);

  readonly providerName = computed(() => this.providerData()?.name || '');
  readonly tariffsCount = computed(() => this.providerData()?.tariffs?.length || 0);

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.comparatorService.invalidateTariffs();
      this.globalLoading.start();
      this.loadData();
    }
  }

  private loadData(): void {
    this.loading.set(true);
    this.error.set(null);

    // Full tree (incl. brand-exclusive products) so admins can still edit them.
    this.providerService.getByUser().pipe(
      switchMap(p => p.id ? this.providerService.getTree(p.id) : of(p)),
    ).subscribe({
      next: (response) => {
        this.providerData.set(response);
        this.loading.set(false);
        this.globalLoading.stop();
      },
      error: () => {
        this.error.set('Error al cargar los datos del proveedor');
        this.loading.set(false);
        this.globalLoading.stop();
      },
    });
  }

  setActiveTab(tab: TabType): void {
    this.activeTab.set(tab);
  }

  onExportExcel(): void {
    const providerId = this.providerData()?.id;
    if (!providerId || this.exporting()) return;

    this.exporting.set(true);
    this.providerService.downloadExcel(providerId).subscribe({
      next: blob => {
        this.exporting.set(false);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'comparado.xlsx';
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => { this.exporting.set(false); },
    });
  }
}
