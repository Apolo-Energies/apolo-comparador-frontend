import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '@apolo-energies/auth';
import { ContractService } from './contract.service';
import { TramitacionItem, TramitacionService } from './tramitacion.service';
import { ContratoClienteRow } from '../models/contrato.model';

/**
 * Cartera completa para las cifras del Panel de control y el resumen de Contratos.
 * Se carga una vez por usuario y la comparten las dos pantallas: si entra otra cuenta en la misma
 * pestaña (cerrar sesión no recarga la app) se vuelve a pedir, y un alta la marca como caducada. Con «ver como colaborador»
 * el token ya es el del colaborador y la app se recarga, así que no hace falta targetUserId.
 *
 * Nota: no hay un endpoint de agregados, así que las cifras se calculan en el navegador a partir
 * de todos los contratos (limit 20000). Si la cartera crece mucho, conviene un endpoint de resumen.
 */
const DAY = 86_400_000;

@Injectable({ providedIn: 'root' })
export class DashStatsService {
  private readonly contracts = inject(ContractService);
  private readonly tram = inject(TramitacionService);
  private readonly auth = inject(AuthService);

  /** Periodo del Panel (días): lo elige la barra superior y lo usan las cifras y gráficas. */
  readonly days = signal(30);
  readonly rows = signal<ContratoClienteRow[] | null>(null);
  readonly inc = signal<TramitacionItem[] | null>(null);
  readonly error = signal(false);
  /** 403 del backend: la cuenta no tiene delegación de Energy Expert, así que no hay cartera (no es un fallo). */
  readonly noDelegation = signal(false);
  /** Usuario para el que están cargadas las cifras (null = nada cargado). */
  private loadedFor: string | null = null;
  /** Cada carga lleva su número: la respuesta de una carga anterior (de otra cuenta) se descarta. */
  private seq = 0;

  /** Arranca la carga la primera vez que alguien la pide. */
  ensure(): void {
    if (typeof window === 'undefined') return;
    const user = String(this.auth.currentUser()?.id ?? '');
    if (this.loadedFor === user) return;
    this.loadedFor = user;
    this.load();
  }

  /** La cartera cambió (alta enviada): la próxima pantalla que la pida la vuelve a cargar. */
  invalidate(): void {
    this.loadedFor = null;
  }

  /** Vuelve a pedir los datos (botón «Reintentar» o después de cambiar algo). */
  load(): void {
    const n = ++this.seq;
    const live = () => n === this.seq;
    this.rows.set(null); this.inc.set(null); this.error.set(false); this.noDelegation.set(false);
    this.contracts.getContratos({ limit: 20000, orderBy: 'FechaCreacion' }).subscribe({
      next: r => { if (live()) this.rows.set(r.data ?? []); },
      error: (e: HttpErrorResponse) => {
        if (!live()) return;
        this.rows.set([]);
        if (e.status === 403) this.noDelegation.set(true); else this.error.set(true);
      },
    });
    this.tram.getIncidencias().subscribe({
      next: r => { if (live()) this.inc.set(r ?? []); },
      error: () => { if (live()) this.inc.set([]); },
    });
  }

  /**
   * Cifras que comparten el Panel («Requiere atención») y Contratos (KPI de altas): un solo cálculo
   * sobre la cartera cargada. null mientras carga.
   */
  readonly counts = computed(() => {
    const d = this.rows();
    if (!d) return null;
    const now = Date.now();
    const time = (v: string | null | undefined) => (v ? new Date(v).getTime() : NaN);
    const created = (r: ContratoClienteRow) => time(r.FechaCreacion);
    return {
      porFirmar: d.filter(r => r.EstadoFirma === 'pendiente').length,
      caducadas: d.filter(r => r.EstadoFirma === 'expirado' || r.EstadoFirma === 'cancelado').length,
      tramitar: d.filter(r => (r.EstadoResumen ?? '').toUpperCase() === 'PARA_TRAMITAR').length,
      incidencias: this.inc()?.length ?? 0,
      /** Vencen en los próximos 60 días. */
      renovaciones: d.filter(r => { const t = time(r.ProximoVencimiento); return t >= now && t <= now + 60 * DAY; }).length,
      /** Altas de los últimos 30 días y de los 30 anteriores. */
      altas30: d.filter(r => created(r) >= now - 30 * DAY).length,
      altasPrev30: d.filter(r => created(r) >= now - 60 * DAY && created(r) < now - 30 * DAY).length,
    };
  });
}
