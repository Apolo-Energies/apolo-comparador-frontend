import { PagerComponent } from '../../../../shared/ui/pager/pager';
import { AnalyticsHubNavComponent } from '../../../../shared/components/analytics-hub-nav/analytics-hub-nav';
import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef,
  Component, computed, effect, inject, signal, TemplateRef, ViewChild, PLATFORM_ID,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { DataTableComponent, TableColumn } from '@apolo-energies/table';
import { ButtonComponent, InputFieldComponent } from '@apolo-energies/ui';
import { ApoloIcons, DateIcon, DownloadIcon, EmailIcon, filterIcon, SearchIcon, UiIconSource, XIcon } from '@apolo-energies/icons';
import { HistoryService, HistoryItem } from '../../../../core/services/history.service';
import { GlobalLoadingService } from '../../../../core/services/global-loading.service';
import { CollaboratorScopeService } from '../../../../core/services/collaborator-scope.service';
import { TableSkeletonComponent } from '../../../../shared/components/table-skeleton/table-skeleton.component';
import { environment } from '../../../../../environments/environment';
import { EsNumberPipe } from '../../../../shared/pipes/es-number.pipe';
import { AuthService } from '@apolo-energies/auth';
import { getUserRoles } from '../../../../core/helpers/auth.utils';

@Component({
  selector: 'app-history-page',
  standalone: true,
  imports: [AnalyticsHubNavComponent, DataTableComponent, PagerComponent, InputFieldComponent, ButtonComponent, ApoloIcons, TableSkeletonComponent],
  templateUrl: './history-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryPageComponent implements AfterViewInit {
  private historyService     = inject(HistoryService);
  private platformId         = inject(PLATFORM_ID);
  private cdr                = inject(ChangeDetectorRef);
  private globalLoading      = inject(GlobalLoadingService);
  private readonly collaboratorScope = inject(CollaboratorScopeService);
  /** Exportar descarga el historial de todos los colaboradores: solo Master (el backend lo exige). */
  readonly canExport = getUserRoles(inject(AuthService).currentUser()).includes('Master');
  private esNumber           = new EsNumberPipe();
  private isFirstLoad        = true;

  // icons
  readonly searchIcon:   UiIconSource = { type: 'apolo', icon: SearchIcon,   size: 16 };
  readonly filterIcon:   UiIconSource = { type: 'apolo', icon: filterIcon,   size: 16 };
  readonly downloadIcon: UiIconSource = { type: 'apolo', icon: DownloadIcon, size: 16 };
  readonly xIcon:        UiIconSource = { type: 'apolo', icon: XIcon,        size: 16 };
  readonly dateIconSrc:  UiIconSource = { type: 'apolo', icon: DateIcon,  size: 20 };
  readonly emailIconSrc: UiIconSource = { type: 'apolo', icon: EmailIcon, size: 20};

  // filters
  readonly filterUser      = signal('');
  readonly filterEmail     = signal('');
  readonly filterStartDate = signal('');
  readonly filterEndDate   = signal('');
  readonly filterCups      = signal('');

  // pagination
  readonly currentPage = signal(1);
  readonly pageSize    = signal(10);
  readonly totalCount  = signal(0);

  readonly loading   = signal(false);
  readonly exporting = signal(false);
  readonly data      = signal<HistoryItem[]>([]);
  readonly isApolo = environment.features.userDetail;

  @ViewChild('emailCellTpl') emailCellTpl!: TemplateRef<{ $implicit: HistoryItem }>;
  @ViewChild('dateCellTpl')  dateCellTpl!:  TemplateRef<{ $implicit: HistoryItem }>;

  columns: TableColumn<HistoryItem>[] = [
    { key: 'userName',          label: 'Usuario',   format: row => row.user?.fullName ?? '-' },
    { key: 'userEmail',         label: 'Email',     textColor: 'text-muted-foreground' },
    { key: 'cups',              label: 'CUPS' },
    { key: 'annualConsumption', label: 'Consumo anual (MWh)', align: 'right',
      format: row => `${this.esNumber.transform(row.annualConsumption / 1000)} MWh` },
    { key: 'createdAt',         label: 'Fecha', align: 'left' },
  ];

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.load();
    }
    // Recarga al cambiar el colaborador seleccionado en Analítica (Master).
    // Se salta la primera ejecución del effect: el load() de arriba ya cubre la carga inicial.
    effect(() => {
      this.collaboratorScope.selected();
      if (this.isFirstLoad) { this.isFirstLoad = false; return; }
      this.currentPage.set(1);
      this.load();
    });
  }

  ngAfterViewInit() {
    const emailCol = this.columns.find(c => c.key === 'userEmail');
    const dateCol  = this.columns.find(c => c.key === 'createdAt');
    if (emailCol) emailCol.cellTemplate = this.emailCellTpl;
    if (dateCol)  dateCol.cellTemplate  = this.dateCellTpl;
    this.cdr.markForCheck();
  }

  formatDate(iso: string): string {
    return new Date(iso)
      .toLocaleString()
  }

  private load() {
    const start = this.filterStartDate() || undefined;
    const end   = this.filterEndDate()   || undefined;
    this.loading.set(true);
    this.globalLoading.start();
    this.historyService.getByFilters({
      fullName:  this.filterUser()  || undefined,
      email:     this.filterEmail() || undefined,
      startDate: start ?? end,
      endDate:   end   ?? start,
      cups:      this.filterCups()  || undefined,
      page:      this.currentPage(),
      pageSize:  this.pageSize(),
      targetUserId: this.collaboratorScope.selected()?.id,
    }).subscribe({
      next: res => {
        this.data.set(res.items);
        this.totalCount.set(res.totalCount);
        this.loading.set(false);
        this.globalLoading.stop();
      },
      error: () => { this.loading.set(false); this.globalLoading.stop(); },
    });
  }

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalCount() / this.pageSize())));

  onSearch() {
    this.currentPage.set(1);
    this.load();
  }

  onClearFilters() {
    this.filterUser.set('');
    this.filterEmail.set('');
    this.filterStartDate.set('');
    this.filterEndDate.set('');
    this.filterCups.set('');
    this.currentPage.set(1);
    this.load();
  }

  onExport(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.historyService.downloadExcel().subscribe({
      next: (blob) => {
        this.exporting.set(false);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `history-report.xlsx`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => { this.exporting.set(false); },
    });
  }

  onPageChange(page: number) {
    this.currentPage.set(page);
    this.load();
  }

  onPageSizeChange(size: number) {
    this.pageSize.set(size);
    this.currentPage.set(1);
    this.load();
  }
}
