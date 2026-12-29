import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, PLATFORM_ID,
  afterNextRender, computed, effect, inject, signal, untracked,
} from '@angular/core';
import { isPlatformBrowser, Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { AuthService } from '@apolo-energies/auth';
import { buildXlsx } from '../../../../core/helpers/xlsx.utils';
import { saveBlob } from '../../../../core/helpers/download.utils';
import { getUserRoles } from '../../../../core/helpers/auth.utils';
import { ContractService } from '../../../../core/services/contract.service';
import { ContratoClienteRow, TipoEnergia } from '../../../../core/models/contrato.model';
import { GlobalLoadingService } from '../../../../core/services/global-loading.service';
import { CollaboratorScopeService } from '../../../../core/services/collaborator-scope.service';
import { RefreshTokenService } from '../../../../core/services/refresh-token.service';
import { TramitacionItem, TramitacionService } from '../../../../core/services/tramitacion.service';
import { OpportunityHubService } from '../../../../core/services/opportunity-hub.service';
import { DashStatsService } from '../../../../core/services/dash-stats.service';
import { PagerComponent } from '../../../../shared/ui/pager/pager';
import { TableSkeletonComponent } from '../../../../shared/components/table-skeleton/table-skeleton.component';
import { toneOf } from '../../../../shared/ui/pill/pill';
import { ContractDetailDrawerComponent } from './components/contract-detail-drawer/contract-detail-drawer';
import { TramitacionPanelComponent } from './components/tramitacion-panel/tramitacion-panel';
import { estadoCls, estadoEntries, estadoLabel, fmtDate, singleEstado } from './contracts-utils';
import { ContractsListController, ContratosColumnFilters } from './contracts-list.controller';
import { nfGroup, nfUpTo1 } from '../../../../core/helpers/format';
import { PopoverDirective } from '../../../../shared/ui/popover/popover';

/** Grupos del resumen: cada cifra de arriba filtra por su grupo de estados. */
const GRUPOS: { key: string; label: string; estados: string[] }[] = [
  { key: 'activo', label: 'Activos', estados: ['activo'] },
  { key: 'curso', label: 'En curso', estados: ['previo', 'para_estudio', 'para_firma', 'para_tramitar', 'confirmado', 'valido'] },
  { key: 'fin', label: 'Bajas y finalizados', estados: ['finalizado', 'baja'] },
  { key: 'rech', label: 'Rechazados', estados: ['ko', 'desestimado', 'anulado'] },
];

/** Columnas opcionales de la tabla (Cliente siempre va). */
const COLS = [
  { k: 'nif', l: 'NIF / CIF' }, { k: 'estado', l: 'Estado' }, { k: 'firma', l: 'Firma' }, { k: 'col', l: 'Colaborador' },
  { k: 'cups', l: 'CUPS' }, { k: 'tipo', l: 'Suministro' }, { k: 'fecha', l: 'Creación' },
] as const;
const COLS_DEF = ['nif', 'estado', 'firma', 'col', 'tipo'];
const COLS_KEY = 'apolo-contratos-cols';


@Component({
  selector: 'app-contracts-page',
  standalone: true,
  imports: [PagerComponent, TableSkeletonComponent, ContractDetailDrawerComponent, TramitacionPanelComponent, PopoverDirective],
  templateUrl: './contracts-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./contracts-page.scss', './contracts-menus.scss', './contracts-table.scss'],
})
export class ContractsPageComponent {
  private readonly contractService   = inject(ContractService);
  private readonly globalLoading     = inject(GlobalLoadingService);
  private readonly collaboratorScope = inject(CollaboratorScopeService);
  private readonly platformId        = inject(PLATFORM_ID);
  private readonly auth              = inject(AuthService);
  private readonly refreshToken      = inject(RefreshTokenService);
  private readonly tramitacion       = inject(TramitacionService);
  private readonly destroyRef        = inject(DestroyRef);
  private readonly hub               = inject(OpportunityHubService);
  private readonly host              = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector          = inject(Injector);
  private readonly route             = inject(ActivatedRoute);
  private readonly router            = inject(Router);
  private readonly location          = inject(Location);
  readonly stats                     = inject(DashStatsService);
  private readonly isBrowser         = isPlatformBrowser(this.platformId);
  private isFirstLoad                = true;

  readonly isMaster = computed(() => getUserRoles(this.auth.currentUser()).includes('Master'));
  readonly delegationId = signal<number | null>(null);
  readonly hasDelegation = computed(() => this.isMaster() || this.delegationId() !== null);

  // «Incidencias»: cambia la tabla por el panel de los contratos con incidencia del tipo elegido (Luz/Gas).
  readonly showTramitacion    = signal(false);
  readonly tramitacionItems   = signal<TramitacionItem[]>([]);
  readonly tramitacionLoading = signal(false);

  private readonly list = new ContractsListController({
    contractService:   this.contractService,
    globalLoading:     this.globalLoading,
    collaboratorScope: this.collaboratorScope,
    onLoaded:          () => {},
  });

  readonly filter         = this.list.filter;
  readonly currentPage    = this.list.currentPage;
  readonly pageSize       = this.list.pageSize;
  readonly loading        = this.list.loading;
  readonly data           = this.list.data;
  readonly filterEstado   = this.list.filterEstado;
  readonly filterFaltante = this.list.filterFaltante;
  readonly filterTipo     = this.list.filterTipo;
  readonly fechaDesde     = this.list.fechaDesde;
  readonly fechaHasta     = this.list.fechaHasta;
  readonly total          = this.list.total;
  readonly colFilters     = this.list.columnFilters;

  /** Búsqueda, Luz/Gas o cualquier filtro aplicado: muestra «Limpiar filtros». */
  get hasAnyFilter(): boolean { return this.list.hasFilters || !!this.filter() || !!this.filterTipo(); }
  /** Filtros dentro de «Más filtros». */
  readonly nMas = computed(() =>
    [this.filterEstado(), this.colFilters().firma, this.filterFaltante(), this.fechaDesde() || this.fechaHasta()].filter(Boolean).length);

  readonly tipoOptions: { value: TipoEnergia | ''; label: string }[] = [
    { value: '', label: 'Todos' }, { value: 'luz', label: 'Luz' }, { value: 'gas', label: 'Gas' },
  ];
  // Todos los estados de contrato (EstadoContrato del backend), en el orden del ciclo de vida.
  readonly estadoOptions = [
    'previo', 'para_estudio', 'para_tramitar', 'para_firma', 'incidencia', 'confirmado', 'valido',
    'activo', 'renovado', 'baja', 'finalizado', 'anulado', 'desestimado', 'ko', 'rechazado',
  ].map(v => ({ value: v, label: estadoLabel(v) }));
  readonly firmaOptions = [
    { value: 'firmado',   label: 'Firmado' },
    { value: 'pendiente', label: 'Pendiente de firma' },
    { value: 'expirado',  label: 'Firma expirada' },
    { value: 'cancelado', label: 'Firma cancelada' },
    { value: 'sin',       label: 'Sin firma' },
  ];
  readonly faltanteOptions: { g: string; o: { value: string; label: string }[] }[] = [
    { g: 'Datos del cliente', o: [
      { value: 'nif', label: 'Sin NIF / CIF' }, { value: 'nombre', label: 'Sin nombre / razón social' },
      { value: 'iban', label: 'Sin IBAN' }, { value: 'telefono', label: 'Sin teléfono' }, { value: 'email', label: 'Sin email' },
    ] },
    { g: 'Documentación', o: [{ value: 'cups', label: 'Sin CUPS' }, { value: 'documentacion', label: 'Sin documentación' }] },
    { g: 'Firma y verificación', o: [{ value: 'firmaSms', label: 'Sin firma SMS' }, { value: 'verificacionLlamada', label: 'Sin verificación llamada' }] },
  ];

  readonly estadoLabel = estadoLabel;
  readonly fmtDate     = fmtDate;
  readonly nf = nfGroup;

  // ── Filtros ──
  onEstadoChange(v: string):   void { this.list.onEstadoChange(v); }
  onFaltanteChange(v: string): void { this.list.onFaltanteChange(v); }
  setFechaDesde(v: string):    void { this.list.onFechaDesdeChange(v); }
  setFechaHasta(v: string):    void { this.list.onFechaHastaChange(v); }
  setColFilter(patch: Partial<ContratosColumnFilters>): void { this.list.setColumnFilter(patch); }
  onTipoChange(v: TipoEnergia | ''): void {
    this.list.onTipoChange(v);
    this.loadTramitacion();
  }
  searchNow(): void { this.list.onSearch(); }
  clearSearch(): void { this.list.filter.set(''); this.list.onSearch(); }
  onClear(): void {
    const habiaTipo = !!this.filterTipo();
    this.grupoPulsado.set('');
    this.list.clearAll();
    if (habiaTipo) this.loadTramitacion();
  }
  /** «Quitar» dentro de «Más filtros»: solo lo de ese panel. */
  clearMas(): void {
    this.list.filterEstado.set(''); this.list.filterFaltante.set('');
    this.list.fechaDesde.set(''); this.list.fechaHasta.set('');
    this.setColFilter({ firma: '' });
  }
  onPageChange(page: number):     void { this.list.onPageChange(page); }
  onPageSizeChange(size: number): void { this.list.onPageSizeChange(size); }

  firmaLabel(v: string): string { return this.firmaOptions.find(o => o.value === v)?.label ?? v; }
  faltanteLabel(v: string): string {
    for (const g of this.faltanteOptions) { const o = g.o.find(x => x.value === v); if (o) return o.label; }
    return v;
  }

  // ── Menús flotantes (Más filtros y Columnas) ──
  readonly fltOpen  = signal(false);
  readonly colsOpen = signal(false);
  closeMenus(): void { this.fltOpen.set(false); this.colsOpen.set(false); }

  // ── Columnas visibles, recordadas en este navegador ──
  readonly colsAll = COLS;
  readonly cols = signal<string[]>(COLS_DEF);
  has(k: string): boolean { return this.cols().includes(k); }
  toggleCol(k: string): void {
    const n = this.has(k) ? this.cols().filter(x => x !== k) : COLS.map(c => c.k as string).filter(x => x === k || this.has(x));
    this.cols.set(n);
    if (this.isBrowser) { try { localStorage.setItem(COLS_KEY, JSON.stringify(n)); } catch { /* sin almacenamiento */ } }
  }
  private readCols(): void {
    try {
      const x: unknown = JSON.parse(localStorage.getItem(COLS_KEY) ?? 'null');
      if (Array.isArray(x)) this.cols.set(COLS.map(c => c.k as string).filter(k => x.includes(k)));
    } catch { /* sin almacenamiento */ }
  }
  readonly nCols = computed(() => 3 + this.cols().length);

  // ── Celdas ──
  estadoDe(r: ContratoClienteRow): string | null { return singleEstado(r) ?? estadoEntries(r)[0]?.estado ?? null; }
  nEstados(r: ContratoClienteRow): number { return estadoEntries(r).length; }
  readonly toneOf = toneOf;
  readonly estadoCls = estadoCls;
  firmaInfo(v: string | null | undefined): { t: string; l: string } {
    switch (v) {
      case 'firmado':   return { t: 'ok', l: 'Firmado' };
      case 'pendiente': return { t: 'wait', l: 'Pendiente' };
      case 'expirado':  return { t: 'off', l: 'Expirado' };
      case 'cancelado': return { t: 'ko', l: 'Cancelado' };
      default:          return { t: 'none', l: 'Sin enviar' };
    }
  }
  nombre(r: ContratoClienteRow): string { return r.RazonSocialCliente || r.NombreCliente || '—'; }

  // ── Selección de filas y Excel (generado en el navegador) ──
  readonly sel = signal<Map<string, ContratoClienteRow>>(new Map());
  readonly nSel = computed(() => this.sel().size);
  readonly exporting = signal(false);
  isSel(r: ContratoClienteRow): boolean { return this.sel().has(r.RowKey ?? ''); }
  toggleSel(r: ContratoClienteRow): void {
    const m = new Map(this.sel()); const k = r.RowKey ?? '';
    if (m.has(k)) m.delete(k); else m.set(k, r);
    this.sel.set(m);
  }
  readonly pageAllSel  = computed(() => { const d = this.data(), m = this.sel(); return d.length > 0 && d.every(r => m.has(r.RowKey ?? '')); });
  readonly pageSomeSel = computed(() => { const m = this.sel(); return !this.pageAllSel() && this.data().some(r => m.has(r.RowKey ?? '')); });
  togglePage(): void {
    const m = new Map(this.sel()); const all = this.pageAllSel();
    for (const r of this.data()) { const k = r.RowKey ?? ''; if (all) m.delete(k); else m.set(k, r); }
    this.sel.set(m);
  }
  clearSel(): void { this.sel.set(new Map()); }

  /** Con selección descarga lo seleccionado; sin ella, todo lo que cumple los filtros. */
  downloadExcel(): void {
    if (this.nSel()) { this.writeExcel([...this.sel().values()], `contratos-seleccion-${this.nSel()}`); return; }
    this.exporting.set(true);
    this.contractService.getContratos(this.list.exportQuery()).subscribe({
      next: r => { this.exporting.set(false); this.writeExcel(r.data ?? [], 'contratos'); },
      error: () => this.exporting.set(false),
    });
  }
  private writeExcel(rows: ContratoClienteRow[], base: string): void {
    const firma = (v?: string | null) => this.firmaOptions.find(o => o.value === v)?.label ?? 'Sin firma';
    const estado = (r: ContratoClienteRow) => estadoEntries(r).map(e => (e.count > 1 ? e.count + ' ' : '') + estadoLabel(e.estado)).join(', ')
      || (r.EstadoResumen ? estadoLabel(r.EstadoResumen) : '');
    const header = ['Cliente', 'NIF / CIF', 'CUPS', 'Suministro', 'Estado', 'Firma', 'Incidencia', 'Colaborador', 'Producto', 'Tarifa', 'Consumo (kWh)', 'Inicio', 'Fin', 'Creación'];
    const data = rows.map(r => [
      r.RazonSocialCliente || r.NombreCliente || '', r.NIF || '', (r.CUPS ?? []).join(', '), r.TipoEnergia === 'gas' ? 'Gas' : 'Luz',
      estado(r), firma(r.EstadoFirma), r.TieneIncidencia ? 'Sí' : 'No', r.NombreDelegacion || '', r.Producto || '', r.Tarifa || '',
      r.ConsumoTotal != null ? Math.round(r.ConsumoTotal) : null, fmtDate(r.FechaInicio), fmtDate(r.FechaFin), fmtDate(r.FechaCreacion),
    ].map(v => (v === '—' ? '' : v)));
    const hoy = new Date().toISOString().slice(0, 10);
    saveBlob(buildXlsx('Contratos', header, data, [36, 14, 26, 10, 18, 18, 10, 30, 22, 10, 14, 12, 12, 12]), `${base}-${hoy}.xlsx`);
  }

  // ── Resumen por estados (misma cartera que el Panel, sin otra carga) ──
  readonly grupos = GRUPOS;
  readonly conteoListo = computed(() => this.stats.rows() !== null);
  readonly conteo = computed(() => {
    const d = this.stats.rows() ?? [];
    const by = new Map<string, number>();
    for (const r of d) { const k = (r.EstadoResumen ?? '').toLowerCase(); by.set(k, (by.get(k) ?? 0) + 1); }
    const grupos = GRUPOS.map(g => {
      const est = g.estados.map(e => ({ key: e, label: estadoLabel(e), n: by.get(e) ?? 0 }));
      return { ...g, est, n: est.reduce((a, x) => a + x.n, 0) };
    });
    return { total: d.length, grupos };
  });
  readonly kpis = computed(() => {
    const c = this.conteo(), s = this.stats.counts();
    const a30 = s?.altas30 ?? 0, p30 = s?.altasPrev30 ?? 0;
    const delta = p30 ? ((a30 - p30) / p30) * 100 : a30 ? 100 : 0;
    const f1 = nfUpTo1;
    const pct = (n: number) => `${f1.format(c.total ? Math.round((n / c.total) * 100) : 0)} %`;
    const g = (k: string) => c.grupos.find(x => x.key === k)?.n ?? 0;
    return [
      { k: '', l: 'Contratos', v: this.nf.format(c.total), up: a30 >= p30, d: `${f1.format(Math.abs(delta))} %`, vs: 'en altas este mes' },
      { k: 'activo', l: 'Activos', v: this.nf.format(g('activo')), up: true, d: pct(g('activo')), vs: 'del total' },
      { k: 'curso', l: 'En curso', v: this.nf.format(g('curso')), up: true, d: pct(g('curso')), vs: 'del total' },
      { k: 'fin', l: 'Bajas y finalizados', v: this.nf.format(g('fin')), up: false, d: pct(g('fin')), vs: 'del total' },
    ];
  });
  /** Grupo abierto en el resumen: el del estado filtrado o el que se ha pulsado. */
  private readonly grupoPulsado = signal('');
  readonly grupoSel = computed(() => {
    const e = this.filterEstado();
    if (e) return GRUPOS.find(g => g.estados.includes(e))?.key ?? '';
    return this.grupoPulsado();
  });
  kpiOn(k: string): boolean { return this.grupoSel() === k && (!!k || !this.filterEstado()); }
  pickGrupo(k: string): void {
    this.grupoPulsado.set(k);
    const g = GRUPOS.find(x => x.key === k);
    if (!k) { if (this.filterEstado()) this.onEstadoChange(''); return; }
    if (g && g.estados.length === 1) this.onEstadoChange(g.estados[0]);
    else if (this.filterEstado() && !g?.estados.includes(this.filterEstado())) this.onEstadoChange('');
  }
  pickEstado(e: string): void { this.onEstadoChange(this.filterEstado() === e ? '' : e); }

  // ── Ficha como página: ?ficha=RowKey; «Atrás» del navegador vuelve a la lista con sus filtros ──
  private readonly fichaKey = toSignal(this.route.queryParamMap.pipe(map(m => m.get('ficha'))), { initialValue: null });
  readonly selectedClient = signal<ContratoClienteRow | null>(null);
  readonly fichaOpen = computed(() => !!this.fichaKey() && !!this.selectedClient());
  private pushedFicha = false;
  private lastKey: string | null = null;
  readonly selIdx = computed(() => { const k = this.selectedClient()?.RowKey; return k ? this.data().findIndex(r => r.RowKey === k) : -1; });
  readonly selPos = computed(() => this.selIdx() < 0 ? '' : `${this.selIdx() + 1} de ${this.data().length}`);

  openDetail(r: ContratoClienteRow): void { this.showFicha(r, false); }
  stepDetail(d: number): void { const r = this.data()[this.selIdx() + d]; if (r) this.showFicha(r, true); }
  private showFicha(r: ContratoClienteRow, replace: boolean): void {
    if (!replace) this.pushedFicha = true;
    this.lastKey = r.RowKey ?? null;
    this.router.navigate([], { relativeTo: this.route, queryParams: { ficha: r.RowKey }, queryParamsHandling: 'merge', replaceUrl: replace });
  }
  closeDetail(): void {
    if (this.pushedFicha) { this.pushedFicha = false; this.location.back(); return; }
    this.router.navigate([], { relativeTo: this.route, queryParams: { ficha: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  constructor() {
    // Enlaces desde el Resumen: ?estado=activo precarga el filtro y ?tramitacion=1 abre «Incidencias».
    const qp = this.route.snapshot.queryParamMap;
    const estado = qp.get('estado');
    if (estado && this.estadoOptions.some(o => o.value === estado)) this.list.filterEstado.set(estado);
    // ?firma=pendiente|expirado|cancelado (enlaces del Panel) precarga el filtro de firma.
    const firma = qp.get('firma');
    if (firma && ['pendiente', 'expirado', 'cancelado'].includes(firma)) {
      this.list.columnFilters.update(f => ({ ...f, firma }));
    }
    const abrirTramitacion = qp.get('tramitacion') === '1';

    if (this.isBrowser) {
      this.readCols();
      this.delegationId.set(this.refreshToken.getDelegationIdFromToken());
      if (this.hasDelegation()) {
        this.list.load();
        this.stats.ensure();
        this.loadTramitacion();
        if (abrirTramitacion && !this.showTramitacion()) this.toggleTramitacion();
      }
      // Mensatek avisa de una firma por SignalR: la página se recarga en segundo plano si hay firmas pendientes.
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
      this.list.load();
    });
    // La ficha sigue a ?ficha=: se abre cuando la fila está cargada; si no existe, se quita el parámetro.
    effect(() => {
      const k = this.fichaKey(), rows = this.data(), loading = this.loading();
      untracked(() => {
        const cur = this.selectedClient();
        if (!k) {
          if (cur) { this.selectedClient.set(null); this.pushedFicha = false; this.focusRow(); }
          return;
        }
        if (cur?.RowKey === k) return;
        const r = rows.find(x => x.RowKey === k);
        if (r) { this.selectedClient.set(r); this.scrollTop(); }
        else if (this.isBrowser && !loading && this.hasDelegation()) {
          this.router.navigate([], { relativeTo: this.route, queryParams: { ficha: null }, queryParamsHandling: 'merge', replaceUrl: true });
        }
      });
    });
  }

  private scrollTop(): void {
    if (this.isBrowser) this.host.nativeElement.closest('.ap-main')?.scrollTo({ top: 0 });
  }
  /** Al volver de la ficha, el foco vuelve a la fila que se abrió. */
  private focusRow(): void {
    const k = this.lastKey;
    if (!this.isBrowser || !k) return;
    afterNextRender(() => {
      const rows = this.host.nativeElement.querySelectorAll<HTMLElement>('tbody tr[data-key]');
      Array.from(rows).find(tr => tr.dataset['key'] === k)?.focus();
    }, { injector: this.injector });
  }

  onRowKey(ev: KeyboardEvent, r: ContratoClienteRow): void {
    if (ev.target !== ev.currentTarget) return;
    if (ev.key === 'Enter') { ev.preventDefault(); this.openDetail(r); }
    else if (ev.key === ' ') { ev.preventDefault(); this.toggleSel(r); }
  }

  toggleTramitacion(): void {
    const show = !this.showTramitacion();
    this.showTramitacion.set(show);
    if (show) { this.closeMenus(); this.loadTramitacion(); }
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
