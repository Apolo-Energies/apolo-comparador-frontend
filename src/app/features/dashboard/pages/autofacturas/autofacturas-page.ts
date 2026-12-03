import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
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
} from '../../../../core/models/autofactura.model';

type Vista = 'mes' | 'colaborador';

@Component({
  selector: 'app-autofacturas-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './autofacturas-page.html',
})
export class AutofacturasPageComponent implements OnInit {
  private readonly service = inject(AutofacturaService);
  private readonly auth    = inject(AuthService);

  /** Master ve todas (con buscador y vista por colaborador); el resto solo las suyas ("Mis autofacturas"). */
  protected readonly esMaster = signal<boolean>(false);

  protected readonly vista     = signal<Vista>('mes');
  protected readonly mes       = signal<string>(new Date().toISOString().slice(0, 7));
  /** Búsqueda por nombre/CIF de colaborador (filtro en cliente). */
  protected readonly busqueda  = signal<string>('');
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

  ngOnInit(): void {
    this.esMaster.set(getUserRoles(this.auth.currentUser()).includes('Master'));
    // Un colaborador/referenciador solo ve lo suyo → vista plana "Mis autofacturas".
    if (!this.esMaster()) this.vista.set('mes');
    this.load();
  }

  protected setVista(v: Vista): void {
    if (!this.esMaster()) return;   // los no-Master no cambian de vista
    if (this.vista() === v) return;
    this.vista.set(v);
    this.load();
  }

  protected onMesChange(value: string): void {
    if (!value) return;
    this.mes.set(value);
    if (this.vista() === 'mes') this.loadPorMes();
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

  protected eur(v: number | null | undefined): string {
    return (v ?? 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
  }

  protected periodo(af: AutofacturaEe | AutofacturaFila): string {
    if (af.periodoInicio && af.periodoFin) return `${af.periodoInicio} – ${af.periodoFin}`;
    return af.periodoFin ?? af.periodoInicio ?? '—';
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
