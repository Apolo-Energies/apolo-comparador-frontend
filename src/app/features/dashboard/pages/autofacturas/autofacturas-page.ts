import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, OnInit, effect, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PillTone } from '../../../../shared/ui/pill/pill';
import { PagerComponent } from '../../../../shared/ui/pager/pager';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '@apolo-energies/auth';
import { getUserRoles } from '../../../../core/helpers/auth.utils';
import { AutofacturaService } from '../../../../core/services/autofactura.service';
import {
  DelegacionIndex,
  AutofacturaEe,
  AutofacturasDelegacionResponse,
  AutofacturaFila,
  PorMesResponse,
  AutofacturaDetalleResponse,
  Impuesto,
  EstadoSincronizacion,
} from '../../../../core/models/autofactura.model';

type Vista = 'mes' | 'colaborador';

@Component({
  selector: 'app-autofacturas-page',
  standalone: true,
  imports: [CommonModule, FormsModule, PagerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './autofacturas-page.html',
})
export class AutofacturasPageComponent implements OnInit {
  private readonly service = inject(AutofacturaService);
  private readonly auth    = inject(AuthService);
  private readonly host    = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  /** Master ve todas (con buscador y vista por colaborador); el resto solo las suyas ("Mis autofacturas"). */
  protected readonly esMaster = signal<boolean>(false);

  protected readonly vista     = signal<Vista>('mes');
  protected readonly mes       = signal<string>(AutofacturasPageComponent.mesActual());
  /** Búsqueda por nombre/CIF de colaborador (filtro en cliente). */
  protected readonly busqueda  = signal<string>('');
  /** Paginación en cliente (las filas del mes ya vienen completas). */
  protected readonly pagina    = signal(1);
  protected readonly tamPagina = signal(15);
  private readonly ajusteFilas = effect((onCleanup) => {
    const el = this.tablaScroll()?.nativeElement;
    if (!el) return;
    const ro = new ResizeObserver(() => this.ajustarFilas());
    ro.observe(el);
    onCleanup(() => ro.disconnect());
  });
  protected readonly loading   = signal(false);
  protected readonly error     = signal<string | null>(null);
  protected readonly generadoEn = signal<string | null>(null);
  protected readonly descargandoId = signal<number | null>(null);

  // Detalle (líneas) de una autofactura al clicarla.
  protected readonly detalleAbierto = signal<number | null>(null);
  protected readonly detalleById    = signal<Record<number, AutofacturaDetalleResponse>>({});
  protected readonly cargandoDetalle = signal<number | null>(null);
  protected readonly errorDetalle    = signal<number | null>(null);

  // Vista "Por mes"
  protected readonly porMes = signal<PorMesResponse | null>(null);

  // Vista "Por colaborador"
  protected readonly scope        = signal<'all' | 'single'>('all');
  protected readonly delegaciones = signal<DelegacionIndex[]>([]);
  protected readonly expanded     = signal<number | null>(null);
  protected readonly afByDeleg    = signal<Record<number, AutofacturasDelegacionResponse>>({});
  protected readonly loadingDeleg = signal<number | null>(null);

  // Sincronización a demanda con EE (solo Master)
  protected readonly sincronizando = signal(false);
  protected readonly avisoSync = signal<{ tipo: 'ok' | 'info' | 'error'; texto: string } | null>(null);
  private sondeo: ReturnType<typeof setTimeout> | null = null;
  private generadoAntesSync: string | null = null;
  private static readonly SONDEO_MS = 3000;

  ngOnInit(): void {
    this.esMaster.set(getUserRoles(this.auth.currentUser()).includes('Master'));
    // Un colaborador/referenciador solo ve lo suyo → vista plana "Mis autofacturas".
    if (!this.esMaster()) this.vista.set('mes');
    this.load();
    this.destroyRef.onDestroy(() => this.pararSondeo());
    // Si ya hay una sincronización en marcha (otra pestaña, otro Master), se muestra.
    if (this.esMaster()) {
      this.service.estadoRefresh().subscribe({
        next: (e) => {
          if (!e.enCurso) return;
          this.generadoAntesSync = e.generadoEn;
          this.sincronizando.set(true);
          this.programarSondeo();
        },
        error: () => {},
      });
    }
  }

  // ── Sincronizar con EE ───────────────────────────────────────────────────
  protected sincronizar(): void {
    if (!this.esMaster() || this.sincronizando()) return;
    this.sincronizando.set(true);
    this.avisoSync.set(null);
    this.generadoAntesSync = this.generadoEn();
    this.service.refresh().subscribe({
      next: (e) => {
        if (e.enCurso) { this.programarSondeo(); return; }
        this.sincronizando.set(false);
        // No arrancó y no hay nada en curso → los datos son de hace un momento.
        if (!e.iniciada && !e.ultimoError) {
          this.avisoSync.set({ tipo: 'info',
            texto: `Los datos ya están al día (${this.fmtGenerado(e.generadoEn)}). Podrás volver a actualizar en unos minutos.` });
          return;
        }
        this.terminarSync(e);
      },
      error: (err: HttpErrorResponse) => {
        this.sincronizando.set(false);
        this.avisoSync.set({ tipo: 'error', texto: err?.error?.message ?? 'No se pudo iniciar la actualización con Energy Expert.' });
      },
    });
  }

  private programarSondeo(): void {
    this.pararSondeo();
    this.sondeo = setTimeout(() => {
      this.sondeo = null;
      this.service.estadoRefresh().subscribe({
        next: (e) => (e.enCurso ? this.programarSondeo() : this.terminarSync(e)),
        // Un fallo puntual de red no corta el seguimiento.
        error: () => this.programarSondeo(),
      });
    }, AutofacturasPageComponent.SONDEO_MS);
  }

  private pararSondeo(): void {
    if (this.sondeo) clearTimeout(this.sondeo);
    this.sondeo = null;
  }

  private terminarSync(e: EstadoSincronizacion): void {
    this.sincronizando.set(false);
    if (e.ultimoError) {
      this.avisoSync.set({ tipo: 'error', texto: 'No se pudo actualizar desde Energy Expert. Se siguen mostrando los datos anteriores.' });
      return;
    }
    if (e.generadoEn !== this.generadoAntesSync) {
      // Datos nuevos: se descartan las cachés locales y se recarga la vista actual.
      this.afByDeleg.set({});
      this.detalleById.set({});
      this.detalleAbierto.set(null);
      this.expanded.set(null);
      this.load();
    }
    this.avisoSync.set({ tipo: 'ok', texto: `Datos actualizados desde Energy Expert (${this.fmtGenerado(e.generadoEn)}).` });
  }

  protected setVista(v: Vista): void {
    if (!this.esMaster()) return;   // los no-Master no cambian de vista
    if (this.vista() === v) return;
    this.vista.set(v);
    this.pagina.set(1);
    this.load();
  }

  protected onMesChange(value: string): void {
    if (!value || value === this.mes()) return;
    this.mes.set(value);
    if (this.vista() === 'mes') this.loadPorMes();
  }

  // ── Selector de mes (calendario propio: input type="month" no existe en Firefox) ──
  protected readonly mesesNombres = Array.from({ length: 12 }, (_, i) =>
    new Date(2000, i, 1).toLocaleString('es-ES', { month: 'long' }));
  protected readonly mesesCortos = Array.from({ length: 12 }, (_, i) =>
    new Date(2000, i, 1).toLocaleString('es-ES', { month: 'short' }).replace('.', ''));

  protected readonly calAbierto = signal(false);
  /** Año que se está mirando en el calendario (puede diferir del mes elegido). */
  protected readonly anioCal = signal<number>(new Date().getFullYear());

  private static ym(anio: number, mes: number): string {
    return `${anio}-${String(mes).padStart(2, '0')}`;
  }
  private static mesActual(): string {
    const hoy = new Date();
    return AutofacturasPageComponent.ym(hoy.getFullYear(), hoy.getMonth() + 1);
  }

  protected mesActualYm(): string { return AutofacturasPageComponent.mesActual(); }
  protected ymCal(mes: number): string { return AutofacturasPageComponent.ym(this.anioCal(), mes); }

  /** "diciembre de 2026" */
  protected mesLargo(): string {
    const [y, m] = this.mes().split('-').map(Number);
    return `${this.mesesNombres[m - 1]} de ${y}`;
  }

  protected toggleCalendario(): void {
    if (!this.calAbierto()) this.anioCal.set(Number(this.mes().slice(0, 4)));
    this.calAbierto.update((v) => !v);
  }

  protected cerrarCalendario(trigger?: HTMLElement): void {
    if (!this.calAbierto()) return;
    this.calAbierto.set(false);
    trigger?.focus();
  }

  protected cambiarAnioCal(delta: number): void { this.anioCal.update((y) => y + delta); }

  protected elegirMes(ym: string, trigger: HTMLElement): void {
    this.pagina.set(1);
    this.onMesChange(ym);
    this.cerrarCalendario(trigger);
  }

  /** Cierra el calendario al pulsar fuera de él (light dismiss). */
  @HostListener('document:pointerdown', ['$event'])
  protected onDocPointerDown(ev: PointerEvent): void {
    if (!this.calAbierto()) return;
    const cal = this.host.nativeElement.querySelector('#af-cal');
    const trigger = this.host.nativeElement.querySelector('[aria-controls="af-cal"]');
    const t = ev.target as Node;
    if (cal?.contains(t) || trigger?.contains(t)) return;
    this.calAbierto.set(false);
  }

  // ── Impuesto: IVA 21% (EE) o IGIC 7% para colaboradores de Canarias (spec 006) ──
  /** "IVA 21%" / "IGIC 7%". Sin dato (respuesta antigua) ⇒ IVA 21%. */
  protected impuestoTxt(x: { impuesto?: Impuesto; impuestoPct?: number } | null | undefined): string {
    return `${x?.impuesto ?? 'IVA'} ${x?.impuestoPct ?? 21}%`;
  }

  /** Conviven IVA e IGIC en estas filas. */
  protected impuestoMixto(filas: AutofacturaEe[]): boolean {
    return new Set(filas.map((f) => f.impuesto ?? 'IVA')).size > 1;
  }

  /** Rótulo de columna/tarjeta: el impuesto común, o "IVA / IGIC" si se mezclan. */
  protected cabeceraImpuesto(filas: AutofacturaEe[]): string {
    if (this.impuestoMixto(filas)) return 'IVA / IGIC';
    return this.impuestoTxt(filas[0]);
  }

  /** Solo se marca la fila IGIC cuando la cabecera no lo dice ya (tabla mixta). */
  protected marcarIgic(af: AutofacturaEe, mixto: boolean): boolean {
    return mixto && af.impuesto === 'IGIC';
  }

  /** IRPF es una retención: se muestra restando. EE lo guarda con el signo de la base
   *  (negativo en rectificativas), así que se invierte el signo en vez de anteponer "−". */
  protected irpfTxt(irpf: number): string {
    return irpf === 0 ? '—' : this.eur(-irpf);
  }

  protected load(): void {
    if (this.vista() === 'mes') this.loadPorMes();
    else this.loadIndex();
  }

  // ── Por mes ──────────────────────────────────────────────────────────────
  private loadPorMes(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service.getPorMes(this.mes()).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.porMes.set(res);
        this.generadoEn.set(res.generadoEn);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.porMes.set(null);
        this.error.set(err?.error?.message ?? 'No se pudieron cargar las autofacturas del mes.');
      },
    });
  }

  // ── Por colaborador ──────────────────────────────────────────────────────
  private loadIndex(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service.getDelegaciones().subscribe({
      next: (res) => {
        this.loading.set(false);
        this.scope.set(res.scope);
        this.delegaciones.set(res.delegaciones ?? []);
        this.generadoEn.set(res.generadoEn);
        if (res.scope === 'single' && res.delegaciones?.length) {
          this.toggleExpand(res.delegaciones[0].idDelegacion);
        }
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.delegaciones.set([]);
        this.error.set(err?.error?.message ?? 'No se pudieron cargar los colaboradores.');
      },
    });
  }

  protected toggleExpand(idDelegacion: number): void {
    const opening = this.expanded() !== idDelegacion;
    this.expanded.set(opening ? idDelegacion : null);
    if (opening && !this.afByDeleg()[idDelegacion]) this.loadAutofacturas(idDelegacion);
  }

  private loadAutofacturas(idDelegacion: number): void {
    this.loadingDeleg.set(idDelegacion);
    this.service.getAutofacturas(idDelegacion).subscribe({
      next: (res) => {
        this.afByDeleg.update((m) => ({ ...m, [idDelegacion]: res }));
        this.loadingDeleg.set(null);
      },
      error: (err: HttpErrorResponse) => {
        this.loadingDeleg.set(null);
        this.afByDeleg.update((m) => ({
          ...m,
          [idDelegacion]: {
            idDelegacion, razonSocial: '', cif: '', autofacturas: [],
            error: err?.error?.message ?? 'No se pudieron cargar las autofacturas de este colaborador.',
          },
        }));
      },
    });
  }

  // ── Filtro por nombre de colaborador ─────────────────────────────────────
  private coincide(razonSocial: string, cif: string): boolean {
    const q = this.busqueda().trim().toLowerCase();
    if (!q) return true;
    return (razonSocial ?? '').toLowerCase().includes(q) || (cif ?? '').toLowerCase().includes(q);
  }

  protected filasPorMes(): AutofacturaFila[] {
    const filas = this.porMes()?.autofacturas ?? [];
    return filas.filter((f) => this.coincide(f.razonSocial, f.cif));
  }

  /** Página válida para `total` filas (si el filtro reduce filas, no quedarse en una página vacía). */
  protected paginaEf(total: number): number {
    const paginas = Math.max(1, Math.ceil(total / this.tamPagina()));
    return Math.min(this.pagina(), paginas);
  }

  private trozo<T>(filas: T[]): T[] {
    const desde = (this.paginaEf(filas.length) - 1) * this.tamPagina();
    return filas.slice(desde, desde + this.tamPagina());
  }

  protected paginaMes(): AutofacturaFila[] { return this.trozo(this.filasPorMes()); }
  protected paginaColab(): DelegacionIndex[] { return this.trozo(this.delegacionesFiltradas()); }

  /** Si la persona elige un tamaño en "Filas", se respeta; si no, se calcula para que quepa sin scroll. */
  private tamManual = false;
  protected cambiarTam(n: number, manual = false): void {
    if (manual) this.tamManual = true;
    if (n === this.tamPagina()) return;
    this.tamPagina.set(n);
    this.pagina.set(1);
  }

  /** Filas que caben en el alto disponible de la tabla (escritorio), para que no haya scroll. */
  private readonly tablaScroll = viewChild<ElementRef<HTMLElement>>('tablaScroll');
  private ajustarFilas(): void {
    const el = this.tablaScroll()?.nativeElement;
    if (!el || this.tamManual || !window.matchMedia('(min-width: 1024px)').matches) return;
    const thead = el.querySelector('thead')?.getBoundingClientRect().height ?? 44;
    const fila = el.querySelector<HTMLElement>('tbody > tr:not(.ui-table__detail)')?.getBoundingClientRect().height || 57;
    const caben = Math.floor((el.clientHeight - thead - 1) / fila);
    if (caben >= 3) this.cambiarTam(caben);
  }

  protected delegacionesFiltradas(): DelegacionIndex[] {
    return this.delegaciones().filter((d) => this.coincide(d.razonSocial, d.cif));
  }

  /** Totales de la vista "Por mes" según el filtro de búsqueda activo. */
  protected totalesMes(): { importe: number; iva: number; irpf: number; total: number } {
    return this.filasPorMes().reduce(
      (acc, f) => ({
        importe: acc.importe + f.importe,
        iva:     acc.iva + f.iva,
        irpf:    acc.irpf + f.irpf,
        total:   acc.total + f.total,
      }),
      { importe: 0, iva: 0, irpf: 0, total: 0 },
    );
  }

  protected autofacturasDe(idDelegacion: number): AutofacturaEe[] {
    const lista = this.afByDeleg()[idDelegacion]?.autofacturas ?? [];
    return this.mes() ? lista.filter((af) => af.mes === this.mes()) : lista;
  }
  protected errorDe(idDelegacion: number): string | null {
    return this.afByDeleg()[idDelegacion]?.error ?? null;
  }

  // ── Detalle de una autofactura ───────────────────────────────────────────
  protected toggleDetalle(idAutoFactura: number): void {
    const abriendo = this.detalleAbierto() !== idAutoFactura;
    this.detalleAbierto.set(abriendo ? idAutoFactura : null);
    if (abriendo && !this.detalleById()[idAutoFactura]) this.cargarDetalle(idAutoFactura);
  }

  private cargarDetalle(idAutoFactura: number): void {
    this.cargandoDetalle.set(idAutoFactura);
    this.errorDetalle.set(null);
    this.service.getDetalle(idAutoFactura).subscribe({
      next: (res) => {
        this.detalleById.update((m) => ({ ...m, [idAutoFactura]: res }));
        this.cargandoDetalle.set(null);
      },
      error: () => {
        this.cargandoDetalle.set(null);
        this.errorDetalle.set(idAutoFactura);
      },
    });
  }

  protected detalleDe(idAutoFactura: number): AutofacturaDetalleResponse | null {
    return this.detalleById()[idAutoFactura] ?? null;
  }

  // ── Común ────────────────────────────────────────────────────────────────
  protected downloadPdf(af: { idAutoFactura: number; referencia: string | null }): void {
    if (this.descargandoId()) return;
    this.descargandoId.set(af.idAutoFactura);
    this.service.downloadPdf(af.idAutoFactura).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `Autofactura_${af.referencia || af.idAutoFactura}.pdf`;
        link.click();
        URL.revokeObjectURL(url);
        this.descargandoId.set(null);
      },
      error: (err: HttpErrorResponse) => {
        this.descargandoId.set(null);
        this.error.set(err?.error?.message ?? 'No se pudo descargar el PDF desde Energy Expert.');
      },
    });
  }

  protected conAutofacturas(d: DelegacionIndex[]): number { return d.filter((x) => x.nAutofacturas > 0).length; }
  protected suma(d: DelegacionIndex[], k: 'nContratos' | 'nAutofacturas'): string {
    return d.reduce((a, x) => a + (x[k] ?? 0), 0).toLocaleString('es-ES');
  }

  /** Dos iniciales del colaborador para el círculo de la tabla. */
  protected iniciales(n: string | null | undefined): string {
    const w = (n ?? '').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    return ((w[0]?.[0] ?? '') + (w[1]?.[0] ?? '')).toUpperCase() || '—';
  }

  protected eur(v: number | null | undefined): string {
    return (v ?? 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
  }

  protected periodo(af: AutofacturaEe | AutofacturaFila): string {
    if (af.periodoInicio && af.periodoFin) return `${af.periodoInicio} – ${af.periodoFin}`;
    return af.periodoFin ?? af.periodoInicio ?? '—';
  }

  /** Cobrada = verde (ok), Emitida = azul (informativo), Simulada y otros = gris. */
  protected estadoTone(e: string): PillTone {
    switch ((e || '').toUpperCase()) {
      case 'C': return 'success';
      case 'E': return 'info';
      default:  return 'neutral';
    }
  }

  /** Solo E/C/S son estados reales; el resto (p. ej. "Todos", que manda EE) va como texto suave. */
  protected estadoConocido(e: string): boolean {
    return ['E', 'C', 'S'].includes((e || '').toUpperCase());
  }

  protected estadoLabel(e: string): string {
    switch ((e || '').toUpperCase()) {
      case 'E': return 'Emitida';
      case 'C': return 'Cobrada';
      case 'S': return 'Simulada';
      default:  return e || '—';
    }
  }

  /** Hay snapshot precargado (el job ya corrió al menos una vez). */
  protected datosListos(): boolean {
    const iso = this.generadoEn();
    if (!iso) return false;
    const d = new Date(iso);
    return !isNaN(d.getTime()) && d.getFullYear() >= 2000;
  }

  protected fmtGenerado(iso: string | null): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime()) || d.getFullYear() < 2000) return '';
    return d.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
  }
}
