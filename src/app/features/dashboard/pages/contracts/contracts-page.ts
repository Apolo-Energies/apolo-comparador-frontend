import { NgTemplateOutlet } from '@angular/common';
import { buildXlsx } from '../../../../core/helpers/xlsx.utils';
import { saveBlob } from '../../../../core/helpers/download.utils';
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
import { ActivatedRoute, Router } from '@angular/router';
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

const GRUPOS_CT: { key: string; label: string; hint: string; estados: string[] }[] = [
  { key: 'activo', label: 'Activos', hint: 'Suministrando', estados: ['activo'] },
  { key: 'curso', label: 'En curso', hint: 'Del previo a la validación', estados: ['previo', 'para_estudio', 'para_firma', 'para_tramitar', 'confirmado', 'valido'] },
  { key: 'fin', label: 'Bajas y finalizados', hint: 'Ya no suministran', estados: ['finalizado', 'baja'] },
  { key: 'rech', label: 'Rechazados', hint: 'KO, desestimados y anulados', estados: ['ko', 'desestimado', 'anulado'] },
];

@Component({
  selector: 'app-contracts-page',
  standalone: true,
  imports: [NgTemplateOutlet, 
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
  /** Tabla simplificada (16-12-2026): solo lo esencial; el resto está en el detalle del contrato. */
  readonly columns = signal<TableColumn<ContratoClienteRow>[]>([
    { key: 'NombreCliente',   label: 'Cliente' },
    { key: 'NombreDelegacion', label: 'Colaborador' },
    { key: 'CUPS',            label: 'CUPS' },
    { key: 'EstadoResumen',   label: 'Estado' },
    { key: 'FechaCreacion',   label: 'Creación' },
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
  private readonly router = inject(Router);

  // ── Rediseño (16-12-2026): resumen por estados como en el Panel y tres versiones de la página ──
  /** Versión fijada por Javi: 1 «Pestañas» (16-12-2026). Las otras dos siguen en el código. */
  readonly v = signal('1');
  // Formatos en prueba: tabla y resumen de arriba, combinables.
  readonly tbs = [{ id: '1', l: 'Actual' }, { id: '2', l: 'Limpia' }, { id: '3', l: 'Compacta' }, { id: '4', l: 'Filas sueltas' }, { id: '5', l: 'Apolo' }];
  readonly tps = [{ id: '1', l: 'Pestañas' }, { id: '2', l: 'Tarjetas' }, { id: '3', l: 'Barra' }, { id: '4', l: 'Píldoras' }];
  private ls(k: string, ok: string[]): string { try { const x = localStorage.getItem(k); return x && ok.includes(x) ? x : '1'; } catch { return '1'; } }
  readonly tb = signal('5'); // Tabla «Apolo» fijada por Javi (16-12-2026)
  readonly tp = signal(this.ls('apolo-contratos-tp', ['1', '2', '3', '4']));
  readonly fls = [{ id: '5', l: 'Mezcla A · Total y Filtros' }, { id: '6', l: 'Mezcla B · Luz/Gas y Más filtros' }];
  readonly fl = signal('6'); // Mezcla B «Luz/Gas y Más filtros» fijada por Javi (16-12-2026)
  setFl(x: string): void { this.fl.set(x); this.fltOpen.set(false); try { localStorage.setItem('apolo-contratos-fl', x); } catch { /* */ } }
  readonly fltOpen = signal(false);
  readonly nMas = computed(() => (this.filterEstado() ? 1 : 0) + (this.colFilters().firma ? 1 : 0));
  readonly nFiltros = computed(() => (this.filterTipo() ? 1 : 0) + (this.filterEstado() ? 1 : 0) + (this.colFilters().firma ? 1 : 0));
  firmaLabel(v: string): string { return this.firmaOptions.find(o => o.value === v)?.label ?? v; }
  setTb(x: string): void { this.tb.set(x); try { localStorage.setItem('apolo-contratos-tb', x); } catch { /* */ } }
  setTp(x: string): void { this.tp.set(x); try { localStorage.setItem('apolo-contratos-tp', x); } catch { /* */ } }
  pctR(n: number): string { return new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 }).format(this.pctOf(n)); }
  // ── Tabla «Apolo»: columnas a elegir y vistas guardadas (en este navegador) ──
  readonly colsAll = [
    { k: 'nif', l: 'NIF / CIF' }, { k: 'estado', l: 'Estado' }, { k: 'firma', l: 'Firma' }, { k: 'col', l: 'Colaborador' },
    { k: 'cups', l: 'CUPS' }, { k: 'tipo', l: 'Suministro' }, { k: 'fecha', l: 'Creación' },
  ];
  readonly cols = signal<string[]>((() => {
    const def = ['nif', 'estado', 'firma', 'col', 'tipo'];
    try {
      const x = JSON.parse(localStorage.getItem('apolo-contratos-cols') ?? 'null');
      if (!Array.isArray(x)) return def;
      // La columna Firma se añadió después: se incorpora una vez a las selecciones guardadas.
      if (!localStorage.getItem('apolo-contratos-cols-firma2')) {
        localStorage.setItem('apolo-contratos-cols-firma2', '1');
        if (!x.includes('firma')) { const i = x.indexOf('estado'); x.splice(i >= 0 ? i + 1 : x.length, 0, 'firma'); }
        localStorage.setItem('apolo-contratos-cols', JSON.stringify(x));
      }
      return x;
    } catch { return def; }
  })());
  firmaInfo(v: string | null | undefined): { t: string; l: string } {
    switch (v) {
      case 'firmado': return { t: 'ok', l: 'Firmado' };
      case 'pendiente': return { t: 'wait', l: 'Pendiente' };
      case 'expirado': return { t: 'off', l: 'Expirado' };
      case 'cancelado': return { t: 'ko', l: 'Cancelado' };
      default: return { t: 'none', l: 'Sin enviar' };
    }
  }
  readonly colsOpen = signal(false);
  has(k: string): boolean { return this.cols().includes(k); }
  toggleCol(k: string): void {
    const n = this.has(k) ? this.cols().filter(x => x !== k) : this.colsAll.map(c => c.k).filter(x => x === k || this.has(x));
    this.cols.set(n); try { localStorage.setItem('apolo-contratos-cols', JSON.stringify(n)); } catch { /* */ }
  }
  readonly vistas = signal<{ n: string; estado: string; tipo: TipoEnergia | ''; q: string }[]>((() => { try { return JSON.parse(localStorage.getItem('apolo-contratos-vistas') ?? '[]'); } catch { return []; } })());
  readonly nuevaVista = signal(false);
  private saveVistas(v: { n: string; estado: string; tipo: TipoEnergia | ''; q: string }[]): void { this.vistas.set(v); try { localStorage.setItem('apolo-contratos-vistas', JSON.stringify(v)); } catch { /* */ } }
  addVista(n: string): void {
    n = n.trim(); this.nuevaVista.set(false); if (!n) return;
    this.saveVistas([...this.vistas().filter(x => x.n !== n), { n, estado: this.filterEstado(), tipo: this.filterTipo(), q: this.filter() }]);
  }
  delVista(n: string, ev: Event): void { ev.stopPropagation(); this.saveVistas(this.vistas().filter(x => x.n !== n)); }
  isVista(x: { estado: string; tipo: string; q: string }): boolean { return x.estado === this.filterEstado() && x.tipo === this.filterTipo() && x.q === this.filter(); }
  readonly sinVista = computed(() => !this.filterEstado() && !this.filterTipo() && !this.filter());
  applyVista(x: { estado: string; tipo: TipoEnergia | ''; q: string }): void {
    this.list.filter.set(x.q); this.list.filterTipo.set(x.tipo); this.grupoPulsado.set('');
    this.onEstadoChange(x.estado); this.loadTramitacion();
  }
  verTodos(): void { this.list.filter.set(''); this.list.filterTipo.set(''); this.grupoPulsado.set(''); this.onEstadoChange(''); this.loadTramitacion(); }
  estadoDe(r: ContratoClienteRow): string | null { return this.singleEstado(r) ?? this.estadoEntries(r)[0]?.estado ?? null; }

  // ── Selección de filas y descarga en Excel (generado en el navegador) ──
  readonly sel = signal<Map<string, ContratoClienteRow>>(new Map());
  readonly nSel = computed(() => this.sel().size);
  readonly exporting = signal(false);
  isSel(r: ContratoClienteRow): boolean { return this.sel().has(r.RowKey ?? ''); }
  toggleSel(r: ContratoClienteRow, ev?: Event): void {
    ev?.stopPropagation();
    const m = new Map(this.sel()); const k = r.RowKey ?? ''; if (m.has(k)) m.delete(k); else m.set(k, r); this.sel.set(m);
  }
  readonly pageAllSel = computed(() => { const d = this.visibleData(); const m = this.sel(); return d.length > 0 && d.every(r => m.has(r.RowKey ?? '')); });
  readonly pageSomeSel = computed(() => { const m = this.sel(); return !this.pageAllSel() && this.visibleData().some(r => m.has(r.RowKey ?? '')); });
  togglePage(): void {
    const m = new Map(this.sel()); const all = this.pageAllSel();
    for (const r of this.visibleData()) { const k = r.RowKey ?? ''; if (all) m.delete(k); else m.set(k, r); }
    this.sel.set(m);
  }
  clearSel(): void { this.sel.set(new Map()); }
  /** Descarga lo seleccionado o, sin selección, todo lo que cumple los filtros actuales. */
  downloadExcel(): void {
    if (this.nSel()) { this.writeExcel([...this.sel().values()], `contratos-seleccion-${this.sel().size}`); return; }
    this.exporting.set(true);
    this.contractService.getContratos(this.list.exportQuery()).subscribe({
      next: r => { this.exporting.set(false); this.writeExcel(r.data ?? [], 'contratos'); },
      error: () => this.exporting.set(false),
    });
  }
  private writeExcel(rows: ContratoClienteRow[], base: string): void {
    const firma = (v?: string | null) => this.firmaOptions.find(o => o.value === v)?.label ?? 'Sin firma';
    const estado = (r: ContratoClienteRow) => this.estadoEntries(r).map(e => (e.count > 1 ? e.count + ' ' : '') + this.estadoLabel(e.estado)).join(', ') || (r.EstadoResumen ? this.estadoLabel(r.EstadoResumen) : '');
    const header = ['Cliente', 'NIF / CIF', 'CUPS', 'Suministro', 'Estado', 'Firma', 'Incidencia', 'Colaborador', 'Producto', 'Tarifa', 'Consumo (kWh)', 'Inicio', 'Fin', 'Creación'];
    const data = rows.map(r => [
      r.RazonSocialCliente || r.NombreCliente || '', r.NIF || '', (r.CUPS ?? []).join(', '), r.TipoEnergia === 'gas' ? 'Gas' : 'Luz',
      estado(r), firma(r.EstadoFirma), r.TieneIncidencia ? 'Sí' : 'No', r.NombreDelegacion || '', r.Producto || '', r.Tarifa || '',
      r.ConsumoTotal != null ? Math.round(r.ConsumoTotal) : null, this.fmtDate(r.FechaInicio), this.fmtDate(r.FechaFin), this.fmtDate(r.FechaCreacion),
    ].map(v => (v === '—' ? '' : v)));
    const hoy = new Date().toISOString().slice(0, 10);
    saveBlob(buildXlsx('Contratos', header, data, [36, 14, 26, 10, 18, 18, 10, 30, 22, 10, 14, 12, 12, 12]), `${base}-${hoy}.xlsx`);
  }

  pctOf(n: number): number { const t = this.conteo().total; return t ? (n / t) * 100 : 0; }

  readonly grupos = GRUPOS_CT;
  /** Todos los contratos (sin paginar) solo para contar por estado, igual que el Panel de control. */
  private readonly allRows = signal<ContratoClienteRow[] | null>(null);
  readonly conteo = computed(() => {
    const d = this.allRows() ?? [];
    const by = new Map<string, { n: number; cups: number }>();
    for (const r of d) {
      const k = (r.EstadoResumen ?? '').toLowerCase();
      const a = by.get(k) ?? { n: 0, cups: 0 }; a.n++; a.cups += r.CUPS?.length || 1; by.set(k, a);
    }
    const grupos = GRUPOS_CT.map(g => {
      const est = g.estados.map(e => ({ key: e, label: estadoLabel(e), ...(by.get(e) ?? { n: 0, cups: 0 }) }));
      return { ...g, est, n: est.reduce((a, x) => a + x.n, 0), cups: est.reduce((a, x) => a + x.cups, 0) };
    });
    return { total: d.length, cups: d.reduce((a, r) => a + (r.CUPS?.length || 1), 0), grupos, firmaPend: d.filter(r => r.EstadoFirma === 'pendiente').length };
  });
  readonly conteoListo = computed(() => this.allRows() !== null);

  // ── Contratos con la estructura del vídeo (18-12-2026): cifras arriba, columna derecha con
  //    «Requiere atención», estado de la cartera y suministro, igual que el Panel ──
  private readonly DAY = 86400000;
  /** Cuatro cifras de arriba; se pulsan para filtrar por su grupo. */
  readonly cxKpis = computed(() => {
    const d = this.allRows() ?? [], c = this.conteo(), now = Date.now(), D = this.DAY;
    const t = (r: ContratoClienteRow) => (r.FechaCreacion ? new Date(r.FechaCreacion).getTime() : NaN);
    const a30 = d.filter(r => t(r) >= now - 30 * D).length, p30 = d.filter(r => t(r) >= now - 60 * D && t(r) < now - 30 * D).length;
    const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : a ? 100 : 0);
    const g = (k: string) => c.grupos.find(x => x.key === k)?.n ?? 0;
    const f1 = (n: number) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(Math.abs(n));
    return [
      { k: '', l: 'Contratos', v: this.nf.format(c.total), up: a30 >= p30, d: `${f1(pct(a30, p30))} %`, vs: 'en altas este mes' },
      { k: 'activo', l: 'Activos', v: this.nf.format(g('activo')), up: true, d: `${this.pctR(g('activo'))} %`, vs: 'del total' },
      { k: 'curso', l: 'En curso', v: this.nf.format(g('curso')), up: true, d: `${this.pctR(g('curso'))} %`, vs: 'del total' },
      { k: 'fin', l: 'Bajas y finalizados', v: this.nf.format(g('fin')), up: false, d: `${this.pctR(g('fin'))} %`, vs: 'del total' },
    ];
  });
  /** Barra por estados (como «Estado de la cartera» del Panel). */
  readonly cxSeg = computed(() => {
    const c = this.conteo(), cols: Record<string, string> = { activo: 'var(--n-seg1)', curso: 'var(--n-seg2)', fin: 'var(--n-seg3)', rech: 'var(--n-seg4, var(--n-seg3))' };
    let used = 0;
    return c.grupos.map((g, i) => { const p = i === c.grupos.length - 1 ? Math.max(0, 100 - used) : Math.round(this.pctOf(g.n)); used += p; return { k: g.key, l: g.label, n: g.n, pct: p, c: cols[g.key] }; });
  });
  /** Luz frente a gas, en número de contratos. */
  readonly cxLuz = computed(() => {
    const d = this.allRows() ?? []; const gas = d.filter(r => r.TipoEnergia === 'gas').length;
    return { luz: d.length - gas, gas, pct: d.length ? Math.round(((d.length - gas) / d.length) * 100) : 0 };
  });
  /** «Requiere atención»: cada línea aplica su filtro. */
  readonly cxAttn = computed(() => {
    const d = this.allRows() ?? [];
    const n = (f: (r: ContratoClienteRow) => boolean) => d.filter(f).length;
    const e = (r: ContratoClienteRow) => (r.EstadoResumen ?? '').toLowerCase();
    return [
      { id: 'pend', ic: 'M12 7.5V12l3 2M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z', l: 'Pendientes de firma', n: n(r => r.EstadoFirma === 'pendiente') },
      { id: 'exp', ic: 'M4 20h16M6 16l9.5-9.5a2.1 2.1 0 0 1 3 3L9 19H6z', l: 'Firmas caducadas', n: n(r => r.EstadoFirma === 'expirado') },
      { id: 'tram', ic: 'M6 20V4m0 1h11l-2.5 3.5L17 12H6', l: 'Para tramitar', n: n(r => e(r) === 'para_tramitar') },
      { id: 'inc', ic: 'M10.3 4.2 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0ZM12 9.5v4M12 17h.01', l: 'Incidencias', n: this.tramitacionItems().length },
      { id: 'rech', ic: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM6 6l12 12', l: 'Rechazados', n: n(r => ['ko', 'desestimado', 'anulado'].includes(e(r))) },
    ];
  });
  cxAttnOn(id: string): boolean {
    switch (id) {
      case 'pend': return this.colFilters().firma === 'pendiente';
      case 'exp': return this.colFilters().firma === 'expirado';
      case 'tram': return this.filterEstado() === 'para_tramitar';
      case 'inc': return this.showTramitacion();
      case 'rech': return this.grupoSel() === 'rech';
      default: return false;
    }
  }
  cxAttnGo(id: string): void {
    const on = this.cxAttnOn(id);
    if (id !== 'inc' && this.showTramitacion()) this.toggleTramitacion();
    switch (id) {
      case 'pend': this.setColFilter({ firma: on ? '' : 'pendiente' }); break;
      case 'exp': this.setColFilter({ firma: on ? '' : 'expirado' }); break;
      case 'tram': this.onEstadoChange(on ? '' : 'para_tramitar'); break;
      case 'inc': this.toggleTramitacion(); break;
      case 'rech': this.pickGrupo(on ? '' : 'rech'); break;
    }
  }
  /** Grupo abierto en el resumen: el del estado filtrado o el que se ha pulsado. */
  private readonly grupoPulsado = signal<string>('');
  readonly grupoSel = computed(() => {
    const e = this.filterEstado();
    if (e) return GRUPOS_CT.find(g => g.estados.includes(e))?.key ?? '';
    return this.grupoPulsado();
  });
  pickGrupo(k: string): void {
    this.grupoPulsado.set(k);
    const g = GRUPOS_CT.find(x => x.key === k);
    if (!k) { if (this.filterEstado()) this.onEstadoChange(''); return; }
    if (g && g.estados.length === 1) this.onEstadoChange(g.estados[0]);
    else if (this.filterEstado() && !g?.estados.includes(this.filterEstado())) this.onEstadoChange('');
  }
  pickEstado(e: string): void { this.onEstadoChange(this.filterEstado() === e ? '' : e); }
  readonly nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
  ini(r: ContratoClienteRow): string {
    const n = (r.RazonSocialCliente || r.NombreCliente || '?').trim();
    return n.split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toUpperCase();
  }
  private loadConteo(): void {
    this.contractService.getContratos({ limit: 20000, orderBy: 'FechaCreacion', targetUserId: this.collaboratorScope.selected()?.id }).subscribe({
      next: r => this.allRows.set(r.data ?? []),
      error: () => this.allRows.set([]),
    });
  }

  constructor() {
    // Enlaces desde el Resumen: ?estado=activo precarga el filtro de estado y
    // ?tramitacion=1 abre el panel "En tramitación". No cambia la llamada HTTP (ya admite estado).
    const qp = this.route.snapshot.queryParamMap;
    const estado = qp.get('estado');
    if (estado && this.estadoOptions.some(o => o.value === estado)) this.list.filterEstado.set(estado);
    const abrirTramitacion = qp.get('tramitacion') === '1';
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(m => {
      if (this.fichaFmt() !== 'pagina') return;
      const k = m.get('ficha');
      if (!k) { if (this.selectedClient()) this.selectedClient.set(null); return; }
      if (this.selectedClient()?.RowKey !== k) {
        const r = this.visibleData().find(x => x.RowKey === k);
        if (r) this.selectedClient.set(r);
      }
    });

    if (isPlatformBrowser(this.platformId)) {
      this.delegationId.set(this.refreshToken.getDelegationIdFromToken());
      if (this.hasDelegation()) {
        this.load();
        this.loadConteo();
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
      this.loadConteo();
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
    // En «Fila», pulsar la fila abierta la vuelve a plegar.
    if (this.fichaFmt() === 'fila' && this.selectedClient()?.RowKey === c.RowKey) { this.selectedClient.set(null); return; }
    this.showFicha(c);
  }

  // Ficha del servicio como página propia (Javi, 18-12-2026): ocupa el sitio de la lista,
  // lleva ?ficha= en la dirección y «Atrás» del navegador vuelve a la lista con sus filtros.
  readonly fichaFmt = signal<'pagina' | 'modal' | 'fila'>('pagina');
  readonly pageOpen = computed(() => this.fichaFmt() === 'pagina' && !!this.selectedClient());
  private showFicha(c: ContratoClienteRow, replace = false): void {
    // En «página» la ficha la abre el cambio de ?ficha= (suscripción de arriba), dentro de la
    // transición del router: así la lista se desvanece y la ficha entra animada.
    if (this.fichaFmt() !== 'pagina') { this.selectedClient.set(c); return; }
    if (isPlatformBrowser(this.platformId)) window.scrollTo({ top: 0 });
    this.router.navigate([], { relativeTo: this.route, queryParams: { ficha: c.RowKey }, queryParamsHandling: 'merge', replaceUrl: replace });
  }
  readonly selIdx = computed(() => { const k = this.selectedClient()?.RowKey; return k ? this.visibleData().findIndex(r => r.RowKey === k) : -1; });
  readonly selPos = computed(() => this.selIdx() < 0 ? '' : `${this.selIdx() + 1} de ${this.visibleData().length}`);
  stepDetail(d: number): void { const r = this.visibleData()[this.selIdx() + d]; if (r) this.showFicha(r, true); }
  readonly nApCols = computed(() => 3 + this.cols().length);

  closeDetail(): void {
    if (this.fichaFmt() !== 'pagina' || !this.route.snapshot.queryParamMap.get('ficha')) { this.selectedClient.set(null); return; }
    this.router.navigate([], { relativeTo: this.route, queryParams: { ficha: null }, queryParamsHandling: 'merge' });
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
