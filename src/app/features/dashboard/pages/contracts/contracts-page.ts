import { PageHeaderComponent } from '../../../../shared/ui/page-header/page-header';
import { PagerComponent } from '../../../../shared/ui/pager/pager';
import { PillComponent, toneOf } from '../../../../shared/ui/pill/pill';
import { EnergyPillComponent } from '../../../../shared/ui/pill/energy-pill';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  PLATFORM_ID,
  signal,
  TemplateRef,
  ViewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DataTableComponent, TableColumn } from '@apolo-energies/table';
import { AuthService } from '@apolo-energies/auth';
import { ContractService } from '../../../../core/services/contract.service';
import { ContratoClienteRow, TipoEnergia } from '../../../../core/models/contrato.model';
import { GlobalLoadingService } from '../../../../core/services/global-loading.service';
import { CollaboratorScopeService } from '../../../../core/services/collaborator-scope.service';
import { RefreshTokenService } from '../../../../core/services/refresh-token.service';
import { TableSkeletonComponent } from '../../../../shared/components/table-skeleton/table-skeleton.component';
import { ContractDetailDrawerComponent } from './components/contract-detail-drawer/contract-detail-drawer';
import { TramitacionPanelComponent } from './components/tramitacion-panel/tramitacion-panel';
import { TramitacionItem, TramitacionService } from '../../../../core/services/tramitacion.service';
import { OpportunityHubService } from '../../../../core/services/opportunity-hub.service';
import {
  applyContratosColumnTemplates, estadoCls, estadoEntries, estadoLabel, fmtDate, singleEstado,
} from './contracts-utils';
import { getUserRoles } from '../../../../core/helpers/auth.utils';
import { ContractsListController, ContratosColumnFilters } from './contracts-list.controller';
import {
  ColumnFilterComponent, ColumnFilterOption, ColumnFilterRange,
} from '../../../../shared/components/column-filter/column-filter.component';

@Component({
  selector: 'app-contracts-page',
  standalone: true,
  imports: [PageHeaderComponent, 
    DataTableComponent, PagerComponent, PillComponent, EnergyPillComponent,
    TableSkeletonComponent,
    ContractDetailDrawerComponent,
    TramitacionPanelComponent,
    ColumnFilterComponent,
  ],
  templateUrl: './contracts-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './contracts-page.scss',
})
export class ContractsPageComponent implements AfterViewInit {
  @ViewChild('tipoTpl')           private tipoTpl!:           TemplateRef<{ $implicit: ContratoClienteRow }>;
  @ViewChild('clienteTpl')        private clienteTpl!:        TemplateRef<{ $implicit: ContratoClienteRow }>;
  @ViewChild('cupsTpl')           private cupsTpl!:           TemplateRef<{ $implicit: ContratoClienteRow }>;
  @ViewChild('fechaInicioTpl')    private fechaInicioTpl!:    TemplateRef<{ $implicit: ContratoClienteRow }>;
  @ViewChild('fechaFinTpl')       private fechaFinTpl!:       TemplateRef<{ $implicit: ContratoClienteRow }>;
  @ViewChild('fechaCreacionTpl')  private fechaCreacionTpl!:  TemplateRef<{ $implicit: ContratoClienteRow }>;
  @ViewChild('estadoTpl')         private estadoTpl!:         TemplateRef<{ $implicit: ContratoClienteRow }>;
  @ViewChild('firmaTpl')          private firmaTpl!:          TemplateRef<{ $implicit: ContratoClienteRow }>;
  @ViewChild('incidenciaTpl')     private incidenciaTpl!:     TemplateRef<{ $implicit: ContratoClienteRow }>;
  @ViewChild('colaboradorTpl')    private colaboradorTpl!:    TemplateRef<{ $implicit: ContratoClienteRow }>;

  @ViewChild('clienteHeaderTpl')     private clienteHeaderTpl!:     TemplateRef<void>;
  @ViewChild('colaboradorHeaderTpl') private colaboradorHeaderTpl!: TemplateRef<void>;
  @ViewChild('cupsHeaderTpl')        private cupsHeaderTpl!:        TemplateRef<void>;
  @ViewChild('inicioHeaderTpl')      private inicioHeaderTpl!:      TemplateRef<void>;
  @ViewChild('finHeaderTpl')         private finHeaderTpl!:         TemplateRef<void>;
  @ViewChild('creacionHeaderTpl')    private creacionHeaderTpl!:    TemplateRef<void>;
  @ViewChild('estadoHeaderTpl')      private estadoHeaderTpl!:      TemplateRef<void>;
  @ViewChild('firmaHeaderTpl')       private firmaHeaderTpl!:       TemplateRef<void>;
  @ViewChild('incidenciaHeaderTpl')  private incidenciaHeaderTpl!:  TemplateRef<void>;

  private readonly contractService   = inject(ContractService);
  private readonly globalLoading     = inject(GlobalLoadingService);
  private readonly collaboratorScope = inject(CollaboratorScopeService);
  private readonly platformId        = inject(PLATFORM_ID);
  private readonly cdr               = inject(ChangeDetectorRef);
  private readonly auth              = inject(AuthService);
  private readonly refreshToken      = inject(RefreshTokenService);
  private readonly tramitacion       = inject(TramitacionService);
  private readonly destroyRef        = inject(DestroyRef);
  private readonly hub               = inject(OpportunityHubService);
  private readonly host              = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector          = inject(Injector);
  private isFirstLoad                = true;

  readonly isMaster = computed(() => getUserRoles(this.auth.currentUser()).includes('Master'));
  readonly delegationId = signal<number | null>(null);
  readonly hasDelegation = computed(() => this.isMaster() || this.delegationId() !== null);

  readonly selectedClient = signal<ContratoClienteRow | null>(null);

  // Chip "Incidencias": cambia la tabla por el panel de los contratos con incidencia del tipo elegido (Luz/Gas).
  readonly showTramitacion    = signal(false);
  readonly tramitacionItems   = signal<TramitacionItem[]>([]);
  readonly tramitacionLoading = signal(false);

  private readonly list = new ContractsListController({
    contractService:   this.contractService,
    globalLoading:      this.globalLoading,
    collaboratorScope:  this.collaboratorScope,
    onLoaded:           () => {},
  });

  readonly filter         = this.list.filter;
  readonly currentPage    = this.list.currentPage;
  readonly pageSize       = this.list.pageSize;
  readonly loading        = this.list.loading;
  readonly data           = this.list.data;
  readonly hasMore        = this.list.hasMore;
  readonly filterEstado   = this.list.filterEstado;
  readonly filterFaltante = this.list.filterFaltante;
  readonly filterTipo     = this.list.filterTipo;
  readonly fechaDesde     = this.list.fechaDesde;
  readonly fechaHasta     = this.list.fechaHasta;
  readonly visibleData    = this.list.data;
  readonly totalPages     = this.list.totalPages;
  readonly totalCount     = this.list.totalCount;
  readonly total          = this.list.total;
  readonly colFilters     = this.list.columnFilters;

  get hasFilters(): boolean { return this.list.hasFilters; }
  /** Búsqueda, Luz/Gas o cualquier filtro aplicado: muestra "Limpiar filtros". */
  get hasAnyFilter(): boolean { return this.list.hasFilters || !!this.filter() || !!this.filterTipo(); }

  onEstadoChange(v: string):      void { this.list.onEstadoChange(v); }
  onFaltanteChange(v: string):    void { this.list.onFaltanteChange(v); }
  onTipoChange(v: TipoEnergia | ''): void {
    this.list.onTipoChange(v);
    this.loadTramitacion();
  }
  setFechaDesde(v: string):       void { this.list.onFechaDesdeChange(v); }
  setFechaHasta(v: string):       void { this.list.onFechaHastaChange(v); }

  readonly tipoOptions: { value: TipoEnergia | ''; label: string }[] = [
    { value: '',    label: 'Todos' },
    { value: 'luz', label: 'Luz' },
    { value: 'gas', label: 'Gas' },
  ];
  setColFilter(patch: Partial<ContratosColumnFilters>): void { this.list.setColumnFilter(patch); }
  setColRange(desde: 'inicioDesde' | 'finDesde' | 'creacionDesde', hasta: 'inicioHasta' | 'finHasta' | 'creacionHasta', r: ColumnFilterRange): void {
    this.list.setColumnFilter({ [desde]: r.from, [hasta]: r.to });
  }

  // Todos los estados de contrato (EstadoContrato del backend), en el orden del ciclo de vida.
  readonly estadoOptions: ColumnFilterOption[] = [
    'previo', 'para_estudio', 'para_tramitar', 'para_firma', 'incidencia', 'confirmado', 'valido',
    'activo', 'renovado', 'baja', 'finalizado', 'anulado', 'desestimado', 'ko', 'rechazado',
  ].map(v => ({ value: v, label: estadoLabel(v) }));

  readonly firmaOptions: ColumnFilterOption[] = [
    { value: 'firmado',   label: 'Firmado' },
    { value: 'pendiente', label: 'Pendiente de firma' },
    { value: 'expirado',  label: 'Firma expirada' },
    { value: 'cancelado', label: 'Firma cancelada' },
    { value: 'sin',       label: 'Sin firma' },
  ];

  readonly incidenciaOptions: ColumnFilterOption[] = [
    { value: 'true',  label: 'Con incidencia' },
    { value: 'false', label: 'Sin incidencia' },
  ];

  clearFilters():                 void { this.list.clearFilters(); }
  onSearch():                     void { this.list.onSearch(); }
  searchNow(): void { this.list.onSearch(); }
  /** La "×" del buscador: vacía y vuelve a cargar. */
  clearSearch(): void { this.list.filter.set(''); this.list.onSearch(); }
  onClear(): void {
    const habiaTipo = !!this.filterTipo();
    this.list.clearAll();
    if (habiaTipo) this.loadTramitacion();
  }
  onPageChange(page: number):     void { this.list.onPageChange(page); }
  onPageSizeChange(size: number): void { this.list.onPageSizeChange(size); }
  load():                         void { this.list.load(); }

  // Mismas columnas que el listado de contratos de Quixotic, más Tipo (luz/gas), Colaborador e Incidencia.
  // Al pulsar una fila se abre el detalle (onTableClick).
  readonly columns = signal<TableColumn<ContratoClienteRow>[]>([
    { key: 'NombreCliente',   label: 'Cliente' },
    { key: 'NombreDelegacion', label: 'Colaborador' },
    { key: 'CUPS',            label: 'CUPS' },
    { key: 'FechaInicio',     label: 'Inicio' },
    { key: 'FechaFin',        label: 'Fin' },
    { key: 'FechaCreacion',   label: 'Creación' },
    { key: 'EstadoResumen',   label: 'Estado' },
    { key: 'EstadoFirma',     label: 'Firma' },
    { key: 'TieneIncidencia', label: 'Incidencia' },
  ]);

  readonly estadoCls      = estadoCls;
  readonly toneOf         = toneOf;
  /** Total con separador de miles (7.538), también con 4 cifras. */
  readonly totalFmt = computed(() =>
    new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions).format(this.total()));
  readonly estadoLabel    = estadoLabel;
  readonly fmtDate        = fmtDate;
  readonly singleEstado   = singleEstado;
  readonly estadoEntries  = estadoEntries;

  private readonly route = inject(ActivatedRoute);

  constructor() {
    // Enlaces desde el Resumen: ?estado=activo precarga el filtro de estado y
    // ?tramitacion=1 abre el panel "En tramitación". No cambia la llamada HTTP (ya admite estado).
    const qp = this.route.snapshot.queryParamMap;
    const estado = qp.get('estado');
    if (estado && this.estadoOptions.some(o => o.value === estado)) this.list.filterEstado.set(estado);
    const abrirTramitacion = qp.get('tramitacion') === '1';

    if (isPlatformBrowser(this.platformId)) {
      this.delegationId.set(this.refreshToken.getDelegationIdFromToken());
      if (this.hasDelegation()) {
        this.load();
        this.loadTramitacion();
        if (abrirTramitacion && !this.showTramitacion()) this.toggleTramitacion();
      }
      // Cuando Mensatek avisa de una firma, el backend lo emite por SignalR y la página actual se
      // recarga en segundo plano: el "Firmado" aparece sin recargar. Solo si hay filas pendientes de firma.
      this.hub.start();
      this.hub.contratoFirmaActualizada$
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => {
          if (this.hasDelegation() && this.data().some(r => r.EstadoFirma === 'pendiente')) this.list.refreshSilently();
        });
    }
    effect(() => {
      this.collaboratorScope.selected();
      if (this.isFirstLoad) { this.isFirstLoad = false; return; }
      if (!this.hasDelegation()) return;
      this.list.currentPage.set(1);
      this.load();
    });
  }

  ngAfterViewInit(): void {
    this.columns.update(cols => applyContratosColumnTemplates(cols, {
      TipoEnergia:     this.tipoTpl,
      NombreCliente:   this.clienteTpl,
      NombreDelegacion: this.colaboradorTpl,
      CUPS:            this.cupsTpl,
      FechaInicio:     this.fechaInicioTpl,
      FechaFin:        this.fechaFinTpl,
      FechaCreacion:   this.fechaCreacionTpl,
      EstadoResumen:   this.estadoTpl,
      EstadoFirma:     this.firmaTpl,
      TieneIncidencia: this.incidenciaTpl,
    }));
    const headers: Record<string, TemplateRef<void>> = {
      NombreCliente:    this.clienteHeaderTpl,
      NombreDelegacion: this.colaboradorHeaderTpl,
      CUPS:             this.cupsHeaderTpl,
      FechaInicio:      this.inicioHeaderTpl,
      FechaFin:         this.finHeaderTpl,
      FechaCreacion:    this.creacionHeaderTpl,
      EstadoResumen:    this.estadoHeaderTpl,
      EstadoFirma:      this.firmaHeaderTpl,
      TieneIncidencia:  this.incidenciaHeaderTpl,
    };
    this.columns.update(cols => cols.map(c => headers[c.key as string] ? { ...c, headerIconTemplate: headers[c.key as string] } : c));
    this.cdr.markForCheck();
    this.markSortedColumn();
  }

  // La tabla siempre va por fecha de creación descendente (servidor): se anuncia en su <th>.
  // lib-data-table no expone aria-sort, así que se pone tras pintar las cabeceras.
  private markSortedColumn(): void {
    afterNextRender(() => {
      const labels = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('thead th'));
      const th = labels.find(h => h.textContent?.includes('Fecha de creación'));
      th?.setAttribute('aria-sort', 'descending');
    }, { injector: this.injector });
  }

  openDetail(c: ContratoClienteRow): void {
    this.selectedClient.set(c);
  }

  closeDetail(): void {
    this.selectedClient.set(null);
  }

  // lib-data-table no emite click de fila: se resuelve por la posición del <tr> en el tbody,
  // que sigue el orden de visibleData().
  onTableClick(ev: MouseEvent): void {
    const tr = (ev.target as HTMLElement).closest('tbody tr');
    if (!tr?.parentElement) return;
    const idx = Array.prototype.indexOf.call(tr.parentElement.children, tr);
    const row = this.visibleData()[idx];
    if (row) this.openDetail(row);
  }

  toggleTramitacion(): void {
    const show = !this.showTramitacion();
    this.showTramitacion.set(show);
    if (show) this.loadTramitacion();
  }

  private tramitacionSeq = 0;

  loadTramitacion(): void {
    // Al cambiar Luz/Gas rápido solo cuenta la última respuesta.
    const seq = ++this.tramitacionSeq;
    this.tramitacionLoading.set(true);
    this.tramitacion.getIncidencias(this.filterTipo() || undefined).subscribe({
      next: items => {
        if (seq !== this.tramitacionSeq) return;
        this.tramitacionItems.set(items);
        this.tramitacionLoading.set(false);
      },
      error: () => {
        if (seq !== this.tramitacionSeq) return;
        this.tramitacionItems.set([]);
        this.tramitacionLoading.set(false);
      },
    });
  }

}
