import { PagerComponent } from '../../../../shared/ui/pager/pager';
import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef,
  Component, computed, effect, inject, signal, TemplateRef, untracked, ViewChild, PLATFORM_ID,
} from '@angular/core';
import { CollaboratorScopeService } from '../../../../core/services/collaborator-scope.service';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { MessageService } from 'primeng/api';
import { DataTableComponent, TableColumn } from '@apolo-energies/table';
import { ButtonComponent, InputFieldComponent, SelectFieldComponent } from '@apolo-energies/ui';
import {
  ApoloIcons, chevronRightIcon, DateIcon, EmailIcon, filterIcon,
  ListIcon, NoteIcon, SearchIcon,
  UiIconSource, XIcon,
} from '@apolo-energies/icons';
import { OpportunitySummary, OpportunityStatus } from '../../../../core/models/opportunity.model';
import { EnergyType } from '../../../../core/models/energy-type.enum';
import { OpportunityService } from '../../../../core/services/opportunity.service';
import { OpportunityStatusBadgeComponent } from './components/opportunity-status-badge/opportunity-status-badge';
import { OpportunitiesBoardComponent } from './components/opportunities-board/opportunities-board';
import { OpportunityDetailDrawerComponent } from './components/opportunity-detail-drawer/opportunity-detail-drawer';
import { EsNumberPipe } from '../../../../shared/pipes/es-number.pipe';
import { environment } from '../../../../../environments/environment';
import { GlobalLoadingService } from '../../../../core/services/global-loading.service';
import { TableSkeletonComponent } from '../../../../shared/components/table-skeleton/table-skeleton.component';
import {
  applyOpportunityColumnTemplates, createOpportunityTableColumns,
  formatOpportunityDate, OPPORTUNITY_KPI_GROUPS, OPPORTUNITY_STATUS_OPTIONS,
  zeroOpportunityCounts,
} from './opportunities-page.helpers';
import { OpportunityFiltersController } from './opportunities-filters.controller';
import { OpportunitiesTableController } from './opportunities-table.controller';
import { SectionIconComponent } from '../../../../shared/ui/section-icon/section-icon';

type ViewMode = 'board' | 'table';

@Component({
  selector: 'app-opportunities-page',
  standalone: true,
  imports: [SectionIconComponent, 
    DataTableComponent, PagerComponent,
    InputFieldComponent, SelectFieldComponent, ButtonComponent,
    OpportunityStatusBadgeComponent,
    OpportunitiesBoardComponent,
    OpportunityDetailDrawerComponent,
    ApoloIcons,
    EsNumberPipe,
    TableSkeletonComponent,
  ],
  templateUrl: './opportunities-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpportunitiesPageComponent implements AfterViewInit {
  private oppService    = inject(OpportunityService);
  private platformId    = inject(PLATFORM_ID);
  private cdr           = inject(ChangeDetectorRef);
  private route         = inject(ActivatedRoute);
  private toast         = inject(MessageService);
  private globalLoading = inject(GlobalLoadingService);

  /** Tipo de energía determinado por la ruta (data.energyType). Default: Electricity. */
  readonly energyType: EnergyType = (this.route.snapshot.data['energyType'] as EnergyType | undefined) ?? EnergyType.Electricity;

  readonly isApolo = environment.features.userDetail;

  readonly searchIcon: UiIconSource = { type: 'apolo', icon: SearchIcon, size: 16 };
  readonly filterIcon: UiIconSource = { type: 'apolo', icon: filterIcon, size: 16 };
  readonly xIcon:      UiIconSource = { type: 'apolo', icon: XIcon,      size: 16 };
  readonly eyeIcon:    UiIconSource = { type: 'apolo', icon: chevronRightIcon, size: 16 };
  readonly dateIcon:   UiIconSource = { type: 'apolo', icon: DateIcon,   size: 16 };
  readonly emailIcon:  UiIconSource = { type: 'apolo', icon: EmailIcon,  size: 14 };
  readonly listIcon:   UiIconSource = { type: 'apolo', icon: ListIcon,   size: 16 };

  readonly tableroIcon: UiIconSource = { type: 'apolo', icon: NoteIcon, size: 14 };
  readonly tablaIcon:   UiIconSource = { type: 'apolo', icon: ListIcon, size: 14 };

  readonly viewMode = signal<ViewMode>('board');
  readonly selectedOpportunityId = signal<string | null>(null);

  // Filtros del filter-bar (draft + snapshot aplicado) — estado y lógica
  // viven en el controller (R1). Signals se exponen por referencia directa
  // para que la plantilla no cambie.
  private readonly filters = new OpportunityFiltersController(this.energyType);

  readonly filterSearch     = this.filters.search;
  readonly filterStatus     = this.filters.status;
  readonly filterDateFrom   = this.filters.dateFrom;
  readonly filterDateTo     = this.filters.dateTo;
  readonly filterUserName   = this.filters.userName;
  readonly filterUserEmail  = this.filters.userEmail;
  readonly filtersOpen      = this.filters.open;
  readonly appliedFilters   = this.filters.applied;
  readonly hasActiveFilters = this.filters.hasActive;
  readonly statusOptions    = OPPORTUNITY_STATUS_OPTIONS;

  readonly counts     = signal<Record<OpportunityStatus, number>>(zeroOpportunityCounts());
  readonly volumes    = signal<Record<OpportunityStatus, number>>(zeroOpportunityCounts());
  readonly conversion = signal(0);

  readonly kpiCards = computed(() => {
    const c = this.counts();
    const v = this.volumes();
    return OPPORTUNITY_KPI_GROUPS.map(g => ({
      label:     g.label,
      count:     c[g.key] ?? 0,
      volumeMwh: (v[g.key] ?? 0) / 1000,
      dot:       g.dot,
      icon:      g.icon,
    }));
  });

  // Vista "tabla" — paginación y llamada al servicio viven en el controller
  // (R1). Signals se exponen por referencia directa para que la plantilla no
  // cambie.
  private readonly table = new OpportunitiesTableController({
    oppService:    this.oppService,
    globalLoading: this.globalLoading,
    cdr:           this.cdr,
    getFilters:    () => this.appliedFilters(),
  });

  readonly currentPage  = this.table.currentPage;
  readonly pageSize     = this.table.pageSize;
  readonly totalCount   = this.table.totalCount;
  readonly loadingTable = this.table.loading;
  readonly tableData    = this.table.data;
  readonly totalPages   = this.table.totalPages;

  @ViewChild('statusCellTpl')   statusCellTpl!:   TemplateRef<{ $implicit: OpportunitySummary }>;
  @ViewChild('clientCellTpl')   clientCellTpl!:   TemplateRef<{ $implicit: OpportunitySummary }>;
  @ViewChild('creatorCellTpl')  creatorCellTpl!:  TemplateRef<{ $implicit: OpportunitySummary }>;
  @ViewChild('updatedCellTpl')  updatedCellTpl!:  TemplateRef<{ $implicit: OpportunitySummary }>;
  @ViewChild('actionsCellTpl')  actionsCellTpl!:  TemplateRef<{ $implicit: OpportunitySummary }>;
  @ViewChild('board')           board?: OpportunitiesBoardComponent;

  columns: TableColumn<OpportunitySummary>[] = createOpportunityTableColumns();

  private readonly scope = inject(CollaboratorScopeService);

  constructor() {
    if (!isPlatformBrowser(this.platformId)) return;
    // Selector "Colaborador" de la cabecera: al cambiarlo, recargar con ese colaborador
    // (OpportunityService añade el targetUserId). La primera ejecución es la carga inicial.
    let first = true;
    effect(() => {
      this.scope.selected();
      if (first) { first = false; return; }
      untracked(() => {
        if (this.viewMode() === 'board') this.board?.reload();
        else this.table.reload();
      });
    });
  }

  ngAfterViewInit() {
    applyOpportunityColumnTemplates(this.columns, {
      status:    this.statusCellTpl,
      client:    this.clientCellTpl,
      createdBy: this.creatorCellTpl,
      updatedAt: this.updatedCellTpl,
      actions:   this.actionsCellTpl,
    });
    this.cdr.markForCheck();
  }

  readonly pageTitle = computed(() => this.energyType === EnergyType.Gas ? 'Oportunidades · Gas' : 'Oportunidades · Luz');

  readonly subtitleText = computed(() => {
    const total = (Object.values(this.counts()) as number[]).reduce((s, n) => s + n, 0);
    if (total === 0) return 'Pipeline de ventas';
    return `Pipeline de ventas · ${total.toLocaleString('es-ES')} oportunidades`;
  });

  toggleFilters() { this.filters.toggle(); }

  onFilterKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') this.onSearch();
  }

  onSearch() {
    this.filters.apply();
    if (this.viewMode() === 'board') this.board?.reload();
    else this.table.reload();
  }

  onClearFilters() {
    this.filters.clear();
    if (this.viewMode() === 'board') this.board?.reload();
    else this.table.reload();
  }

  setViewMode(mode: ViewMode) {
    if (this.viewMode() === mode) return;
    this.viewMode.set(mode);
    if (mode === 'table' && this.tableData().length === 0) this.table.load();
  }

  onBoardCounts(totals: Record<OpportunityStatus, number>) {
    const won   = totals[OpportunityStatus.Won]  ?? 0;
    const total = (Object.values(totals) as number[]).reduce((s, n) => s + n, 0);
    this.counts.set(totals);
    this.conversion.set(total > 0 ? (won / total) * 100 : 0);
  }

  onBoardVolumes(vols: Record<OpportunityStatus, number>) {
    this.volumes.set(vols);
  }

  onBoardError(message: string) {
    this.toast.add({
      severity: 'warn',
      summary:  'Transición no permitida',
      detail:   message,
      life:     4500,
    });
  }

  formatDate(iso: string): string {
    return formatOpportunityDate(iso);
  }

  onPageChange(page: number)     { this.table.onPageChange(page); }
  onPageSizeChange(size: number) { this.table.onPageSizeChange(size); }

  openDetail(row: OpportunitySummary) {
    this.selectedOpportunityId.set(row.id);
  }

  closeDrawer() {
    this.selectedOpportunityId.set(null);
  }

  onDrawerUpdated() {
    this.board?.reload();
  }
}
