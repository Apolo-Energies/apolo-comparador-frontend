import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Injector,
  afterNextRender, computed, effect, inject, input, output, signal, viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Dialog } from 'primeng/dialog';
import { MessageService } from 'primeng/api';
import { AuthService } from '@apolo-energies/auth';
import { ContratoClienteRow } from '../../../../../../core/models/contrato.model';
import { ServicioListItem } from '../../../../../../core/models/servicio.model';
import { ContractService } from '../../../../../../core/services/contract.service';
import { QuixoticContractService } from '../../../../../../core/services/quixotic-contract.service';
import { QuixoticInvoice } from '../../../../../../core/models/quixotic-contract.model';
import { IncidenceService, Incidence, IncidenceType, INCIDENCE_TYPE_LABELS, INCIDENCE_STATUS_LABELS } from '../../../../../../core/services/incidence.service';
import { TRAMITACION_TIPO_LABELS, TramitacionService, TramitacionTipo } from '../../../../../../core/services/tramitacion.service';
import { saveBlob } from '../../../../../../core/helpers/download.utils';
import { getUserRoles } from '../../../../../../core/helpers/auth.utils';
import { PillComponent, toneOf } from '../../../../../../shared/ui/pill/pill';
import { EnergyPillComponent } from '../../../../../../shared/ui/pill/energy-pill';
import { calcDias, dedupeServiciosByCups, estadoCls, estadoEntries, estadoLabel, fmtDate, fmtKwh, isEstadoPendiente, isEstadoTerminado } from '../../contracts-utils';
import { TablistDirective } from '../../../../../../shared/ui/tablist/tablist';

type Tone = 'ok' | 'warn' | 'bad' | 'mute';
type Periodo = { p: string; consumo: number | null; kw: number | null; energia: number | null; potencia: number | null };

/**
 * Ficha de un contrato como página propia (la abre Contratos con ?ficha=). Luz (Energy Expert): menú lateral
 * con los apartados y cabecera con cifras. Gas (Quixotic): sus datos, incidencias (Master) y facturas.
 */
@Component({
  selector: 'app-contract-detail-drawer',
  standalone: true,
  imports: [NgTemplateOutlet, DecimalPipe, FormsModule, Dialog, PillComponent, EnergyPillComponent, TablistDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './contract-detail-drawer.html',
  styleUrls: ['./contract-detail-drawer.scss', './contract-detail-luz.scss', './contract-detail-gas.scss'],
})
export class ContractDetailDrawerComponent {
  readonly client  = input<ContratoClienteRow | null>(null);
  readonly pos     = input('');
  readonly hasPrev = input(false);
  readonly hasNext = input(false);
  readonly closed = output<void>();
  readonly prev   = output<void>();
  readonly next   = output<void>();

  private contractService   = inject(ContractService);
  private quixoticContracts = inject(QuixoticContractService);
  private incidenceService  = inject(IncidenceService);
  private tramitacion       = inject(TramitacionService);
  private auth              = inject(AuthService);
  private router            = inject(Router);
  private cdr               = inject(ChangeDetectorRef);
  private toast             = inject(MessageService);
  private host              = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector          = inject(Injector);

  readonly services = signal<ServicioListItem[]>([]);
  readonly loading  = signal(false);
  /** Servicio que se ve cuando el cliente tiene varios (un CUPS cada uno). */
  readonly svcIdx = signal(0);
  readonly svc = computed(() => this.services()[this.svcIdx()] ?? this.services()[0] ?? null);

  readonly facturasCache    = signal<Record<number, InvoiceRow[] | 'loading' | 'error'>>({});
  readonly incidenciasCache = signal<Record<number, Incidence[] | 'loading' | 'error'>>({});

  // Formulario de nueva incidencia (solo abierto para 1 servicio a la vez).
  readonly incidenceFormFor = signal<number | null>(null);
  readonly newIncidenceType = signal<string>('ErrorFacturacion');
  readonly newIncidenceDescription = signal<string>('');
  readonly submittingIncidence = signal(false);

  // Solo editable mientras está pendiente de firma: email de facturación e IBAN (lo único que deja patchCliente de EE).
  readonly editingServicioId    = signal<number | null>(null);
  readonly editEmailFacturacion = signal<string>('');
  readonly editIban             = signal<string>('');
  readonly submittingEdit       = signal(false);
  readonly editSvc = computed(() => this.services().find(s => s.Id === this.editingServicioId()) ?? null);
  private readonly editDlg = viewChild<ElementRef<HTMLDialogElement>>('editDlg');

  readonly closeIncidenceTarget     = signal<Incidence | null>(null);
  readonly closeIncidenceNote       = signal<string>('');
  readonly submittingCloseIncidence = signal(false);

  // ── Apartados del menú lateral ──
  readonly ptabs = [
    { k: 'resumen', l: 'Resumen' }, { k: 'producto', l: 'Producto, precios y margen' }, { k: 'cliente', l: 'Datos del cliente' },
    { k: 'punto', l: 'Punto de suministro' }, { k: 'docs', l: 'Documentación' }, { k: 'facturas', l: 'Facturas' }, { k: 'incid', l: 'Incidencias' },
  ];
  readonly ptabIc: Record<string, string> = {
    resumen: 'M4 13h6V4H4zM14 20h6v-9h-6zM14 4v3h6V4zM4 20h6v-3H4z',
    producto: 'M20 7 12 3 4 7v10l8 4 8-4zM4 7l8 4 8-4M12 11v10',
    cliente: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    punto: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    docs: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4',
    incid: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
    facturas: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  };
  readonly ptab = signal('resumen');

  readonly incidenceTypeLabels   = INCIDENCE_TYPE_LABELS;
  readonly incidenceStatusLabels = INCIDENCE_STATUS_LABELS;
  readonly incidenceChangeTypes: IncidenceType[] = ['CambioPotencia', 'CambioTitularidad', 'CambioCuentaBancaria', 'CambioOferta', 'BajaPorCese'];
  readonly incidenceProblemTypes: IncidenceType[] = ['ErrorFacturacion', 'Otra'];
  private readonly incidenceHints: Record<string, string> = {
    CambioPotencia:       'Ej.: subir la potencia de P1 de 4,6 kW a 5,75 kW a partir del 1 de diciembre.',
    CambioTitularidad:    'Ej.: el nuevo titular es Ana López (NIF 12345678Z) desde el 15 de noviembre.',
    CambioCuentaBancaria: 'Ej.: domiciliar en ES91 2100 0418 4502 0005 1332, titular Ana López.',
    CambioOferta:         'Ej.: pasar de la oferta fija a la indexada porque el cliente consume sobre todo de noche.',
    BajaPorCese:          'Ej.: el negocio cierra el 31 de diciembre y el cliente pide la baja del suministro.',
    ErrorFacturacion:     'Ej.: la factura de octubre cobra 2 meses de potencia; debería ser solo 1.',
    Otra:                 'Explica qué ocurre con el máximo detalle posible.',
    'tram:activo':        'Ej.: el CIF adjunto no se lee bien y no se puede tramitar el alta.',
    'tram:rechazado':     'Ej.: la distribuidora lo rechaza porque la potencia no coincide con la del boletín.',
  };
  readonly incidenceHint = computed(() => this.incidenceHints[this.newIncidenceType()] ?? '');

  readonly isMaster = () => getUserRoles(this.auth.currentUser()).includes('Master');

  // Tipos de «qué falta» (Master): van en el mismo formulario con valor 'tram:<tipo>' y se guardan como tramitación.
  readonly faltaTipos: TramitacionTipo[] = ['activo', 'rechazado'];
  readonly faltaTipoLabels = TRAMITACION_TIPO_LABELS;
  readonly faltaDocumentacion = signal('');
  readonly isFaltaType = computed(() => this.newIncidenceType().startsWith('tram:'));

  readonly estadoLabel = estadoLabel;
  readonly fmtDate     = fmtDate;
  readonly fmtKwh      = fmtKwh;
  readonly abs         = Math.abs;

  constructor() {
    effect(() => {
      const c = this.client();
      this.svcIdx.set(0);
      this.ptab.set('resumen');
      this.incidenceFormFor.set(null);
      this.gasFormOpen.set(false);
      if (!c) { this.services.set([]); this.gasInvoices.set([]); return; }
      if (c.Origen === 'quixotic') {
        // Gas (Quixotic): no hay servicios de EE; sus facturas vienen de Quixotic.
        this.services.set([]);
        this.loadGasInvoices(c.IdContratoQuixotic ?? null);
      } else {
        // Si la fila trae 1 CUPS, se filtra para no mostrar los demás servicios del cliente.
        this.loadServices(c.IdCliente, c.CUPS.length === 1 ? c.CUPS[0] : undefined);
      }
      // La página nueva recibe el foco en su título.
      afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('h1')?.focus(), { injector: this.injector });
    });
    // La ventana de edición sigue a editingServicioId.
    effect(() => {
      const d = this.editDlg()?.nativeElement;
      if (!d) return;
      const open = this.editingServicioId() !== null;
      if (open && !d.open) d.showModal();
      else if (!open && d.open) d.close();
    });
  }

  private loadServices(idCliente: number, cups?: string): void {
    if (!idCliente || idCliente <= 0) { this.services.set([]); return; }
    this.loading.set(true);
    this.contractService.getServiciosByCliente(idCliente, 100, cups).subscribe({
      next: rows => { this.services.set(dedupeServiciosByCups(rows)); this.loading.set(false); this.cdr.markForCheck(); },
      error: () => { this.services.set([]); this.loading.set(false); this.cdr.markForCheck(); },
    });
  }

  closeDrawer(): void { this.closed.emit(); }

  private showFeedback(kind: 'error' | 'info', title: string, message: string): void {
    this.toast.add({ severity: kind === 'error' ? 'error' : 'info', summary: title, detail: message, life: 4500 });
  }

  // ── Datos del servicio ──
  isEditableEstado(estado: string | null | undefined): boolean { return isEstadoPendiente(estado); }
  /** Solo contratos vigentes que vencen en los próximos 60 días. */
  canRenovar(s: ServicioListItem): boolean {
    if (isEstadoTerminado(s.Estado)) return false;
    const dias = calcDias(s.FechaFin);
    return dias !== null && dias >= 0 && dias <= 60;
  }
  /** En indexados EE informa el fee sobre el índice, no un precio final de energía. */
  esIndexado(s: ServicioListItem): boolean { return (s.TipoPrecioOfertaCTF ?? '').toUpperCase() === 'I'; }
  readonly toneOf = toneOf;
  estadoCls(estado: string | null | undefined): string { return estadoCls(estado ?? ''); }
  readonly estadoEntries = estadoEntries;

  /**
   * Periodos P1–P6 con precio, consumo o potencia informados (una 2.0TD solo usa P1–P3). EE da el precio final por periodo
   * en c€/kWh (energía) y c€/kW·día (potencia); los consumos vienen en MWh.
   */
  periodos(s: ServicioListItem): Periodo[] {
    const energia  = [s.PrecioEnergiaP1, s.PrecioEnergiaP2, s.PrecioEnergiaP3, s.PrecioEnergiaP4, s.PrecioEnergiaP5, s.PrecioEnergiaP6];
    const potencia = [s.PrecioPotenciaP1, s.PrecioPotenciaP2, s.PrecioPotenciaP3, s.PrecioPotenciaP4, s.PrecioPotenciaP5, s.PrecioPotenciaP6];
    const consumo  = [s.ConsumoAnualP1, s.ConsumoAnualP2, s.ConsumoAnualP3, s.ConsumoAnualP4, s.ConsumoAnualP5, s.ConsumoAnualP6];
    const kw       = [s.PotenciaP1, s.PotenciaP2, s.PotenciaP3, s.PotenciaP4, s.PotenciaP5, s.PotenciaP6];
    return energia
      .map((_, i) => ({
        p: `P${i + 1}`,
        energia:  energia[i]  ?? null,
        potencia: potencia[i] ?? null,
        consumo:  consumo[i] ? consumo[i]! * 1000 : null, // MWh → kWh
        kw:       kw[i] ?? null,
      }))
      .filter(r => !!r.energia || !!r.potencia || !!r.consumo || !!r.kw);
  }

  tipoPrecioLabel(code: string | null | undefined): string {
    const labels: Record<string, string> = { F: 'Fijo', I: 'Indexado', M: 'Mixto' };
    return code ? (labels[code.toUpperCase()] ?? code) : '—';
  }
  fmtPrecio(v: number | null): string { return v != null ? v.toLocaleString('es-ES', { minimumFractionDigits: 4, maximumFractionDigits: 6 }) : '—'; }
  fmtNum(v: number | null, d = 2): string { return v === null ? '—' : v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  fmtKw(v: number | null): string { return v != null ? `${v.toLocaleString('es-ES', { maximumFractionDigits: 3 })} kW` : '—'; }
  fmtEuros(v: number | null | undefined): string { return v != null ? v.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }) : '—'; }
  fdate(v: string | null | undefined): string { return v ? fmtDate(v) : '—'; }
  junta(...v: (string | null | undefined)[]): string { return v.filter(Boolean).join(' ') || '—'; }
  conKw(f: Periodo[]): boolean { return f.some(r => !!r.kw); }
  /** «4.26 MWh» → «4,26» y «MWh», para poner la cifra grande y la unidad pequeña. */
  kwhV(n: number | null | undefined): string { const t = fmtKwh(n ?? 0); return t === '—' ? '—' : t.split(' ')[0].replace('.', ','); }
  kwhU(n: number | null | undefined): string { const t = fmtKwh(n ?? 0); return t === '—' ? '' : t.split(' ')[1] ?? ''; }
  barPct(rows: Periodo[], v: number | null): number { const max = Math.max(0, ...rows.map(r => r.consumo ?? 0)); return max && v ? Math.max(2, (v / max) * 100) : 0; }
  topPeriodo(rows: Periodo[]): string { const t = [...rows].sort((a, b) => (b.consumo ?? 0) - (a.consumo ?? 0))[0]; return t?.consumo ? t.p : '—'; }
  potLinea(f: Periodo[]): string { const r = f.filter(x => x.kw); return r.length ? r.map(x => `${x.p} ${this.fmtNum(x.kw!)}`).join(' · ') + ' kW' : 'Sin informar'; }
  esEmpresa(nif: string | null | undefined): boolean { return /^[ABCDEFGHJNPQRSUVW]/i.test((nif ?? '').trim()); }
  pagoLabel(t: string | null | undefined): string {
    const m: Record<string, string> = { D: 'Domiciliación', T: 'Transferencia', R: 'Recibo' };
    return t ? (m[t.toUpperCase()] ?? t) : '—';
  }
  firmaLabel(f: string | null | undefined): string {
    return ({ firmado: 'Firmado', pendiente: 'Pendiente de firma', expirado: 'Firma caducada', cancelado: 'Firma cancelada' } as Record<string, string>)[f ?? ''] ?? 'Sin firma';
  }
  /** Fee (indexado) o precio de energía medio, en €/MWh, de los periodos con valor. */
  feeMwh(s: ServicioListItem): number | null {
    const v = this.periodos(s).map(r => r.energia).filter((x): x is number => !!x);
    return v.length ? (v.reduce((a, b) => a + b, 0) / v.length) * 10 : null; // c€/kWh → €/MWh
  }
  feeIgual(s: ServicioListItem): boolean { const v = this.periodos(s).map(r => r.energia).filter(x => !!x); return v.every(x => x === v[0]); }
  margenMwh(s: ServicioListItem): number | null {
    const mwh = this.consumoServicio(s) / 1000;
    return mwh > 0 && s.ImporteBaseComisiones ? s.ImporteBaseComisiones / mwh : null;
  }
  diasBaja(s: ServicioListItem): number | null { return s.FechaFin ? calcDias(s.FechaFin) : null; }
  /** Parte transcurrida de la vigencia, 0–100. */
  vigPct(s: ServicioListItem): number {
    const a = s.FechaInicio ? Date.parse(s.FechaInicio) : NaN, b = s.FechaFin ? Date.parse(s.FechaFin) : NaN;
    if (isNaN(a) || isNaN(b) || b <= a) return 0;
    return Math.min(100, Math.max(0, ((Date.now() - a) / (b - a)) * 100));
  }

  /**
   * Consumo del servicio: el del contrato por CUPS (alineado con ConsumoTotal del cliente) y, si no hay,
   * los campos del servicio de EE (en MWh).
   */
  consumoServicio(s: ServicioListItem): number {
    const porCups = this.client()?.ConsumoPorCups ?? {};
    const fromContract = s.CUPS ? porCups[s.CUPS] : undefined;
    if (fromContract && fromContract > 0) return fromContract;
    if (s.ConsumoAnualContrato)   return s.ConsumoAnualContrato * 1000;
    if (s.ConsumoAnualSuministro) return s.ConsumoAnualSuministro * 1000;
    const p = [s.ConsumoAnualP1, s.ConsumoAnualP2, s.ConsumoAnualP3, s.ConsumoAnualP4, s.ConsumoAnualP5, s.ConsumoAnualP6];
    return p.reduce<number>((acc, v) => acc + (v ?? 0), 0) * 1000;
  }

  /** Qué toca hacer con el contrato ahora, en una frase. */
  siguiente(s: ServicioListItem, c: ContratoClienteRow): { t: string; d: string; tone: Tone } {
    const e = (s.Estado ?? '').toUpperCase();
    const dias = this.diasBaja(s);
    if (c.TieneIncidencia) return { t: 'Tiene una incidencia abierta', d: 'Revísela en Incidencias para que el contrato pueda seguir.', tone: 'bad' };
    if (c.EstadoFirma === 'expirado') return { t: 'La firma ha caducado', d: 'Hay que volver a enviar el contrato al cliente para que lo firme.', tone: 'bad' };
    if (e === 'PARA_FIRMA' || c.EstadoFirma === 'pendiente') return { t: 'Esperando la firma del cliente', d: 'Cuando firme, el contrato pasará a tramitarse.', tone: 'warn' };
    if (e === 'PARA_TRAMITAR') return { t: 'Listo para tramitar', d: 'Firmado. Falta enviarlo a la distribuidora.', tone: 'warn' };
    if (e === 'PREVIO' || e === 'PARA_ESTUDIO') return { t: 'En estudio', d: 'Aún no se ha enviado a firma.', tone: 'warn' };
    if (e === 'VALIDO' || e === 'CONFIRMADO') return { t: 'Validado, pendiente de activar', d: 'La distribuidora lo ha aceptado. Se activará en la fecha de inicio.', tone: 'ok' };
    if (['ACTIVO', 'F', 'A', 'RENOVADO', 'R'].includes(e)) {
      if (dias !== null && dias >= 0 && dias <= 60) return { t: `Vence en ${dias} días`, d: 'Buen momento para ofrecer la renovación.', tone: 'warn' };
      return { t: 'Activo', d: s.FechaFin ? `En vigor hasta el ${fmtDate(s.FechaFin)}${s.Renovacion ? ', con renovación automática' : ''}.` : 'Contrato en vigor.', tone: 'ok' };
    }
    if (['KO', 'DESESTIMADO', 'ANULADO', 'RECHAZADO', 'C'].includes(e)) return { t: 'Rechazado', d: 'No llegó a activarse. Revise las incidencias para saber el motivo.', tone: 'bad' };
    if (['BAJA', 'FINALIZADO', 'B'].includes(e)) return { t: 'De baja', d: s.FechaFin ? `Terminó el ${fmtDate(s.FechaFin)}.` : 'El contrato ya no está en vigor.', tone: 'mute' };
    return { t: estadoLabel(s.Estado), d: '', tone: 'mute' };
  }

  /** Pasos del contrato, de la creación a la baja. */
  pasos(s: ServicioListItem, c: ContratoClienteRow): { l: string; f: string; on: boolean; now: boolean }[] {
    const e = (s.Estado ?? '').toUpperCase();
    const firmado = c.EstadoFirma === 'firmado' || ['PARA_TRAMITAR', 'VALIDO', 'CONFIRMADO', 'ACTIVO', 'RENOVADO', 'BAJA', 'FINALIZADO', 'F', 'A', 'R', 'B'].includes(e);
    const activo = ['ACTIVO', 'RENOVADO', 'BAJA', 'FINALIZADO', 'F', 'A', 'R', 'B'].includes(e);
    const valido = ['VALIDO', 'CONFIRMADO'].includes(e);
    const fin = ['BAJA', 'FINALIZADO', 'B'].includes(e);
    const out = [
      { l: 'Creado', f: c.FechaCreacion ? fmtDate(c.FechaCreacion.slice(0, 10)) : '—', on: true, now: false },
      { l: firmado ? 'Firmado' : this.firmaLabel(c.EstadoFirma), f: firmado ? '' : 'Pendiente', on: firmado, now: !firmado },
      { l: 'Validado por la distribuidora', f: '', on: activo || valido, now: firmado && !activo && !valido },
      { l: 'Inicio del suministro', f: s.FechaInicio ? fmtDate(s.FechaInicio) : 'Sin fecha', on: activo, now: valido },
      { l: fin ? 'Baja' : 'Fin de contrato', f: s.FechaFin ? fmtDate(s.FechaFin) : 'Sin fecha', on: fin, now: activo && !fin },
    ];
    if (['KO', 'DESESTIMADO', 'ANULADO', 'RECHAZADO', 'C'].includes(e)) {
      return [out[0], { l: estadoLabel(s.Estado), f: s.FechaEstado ? fmtDate(s.FechaEstado) : '', on: true, now: true }];
    }
    return out;
  }

  /** Dato corto bajo cada apartado del menú. */
  tabMeta(k: string, s: ServicioListItem, c: ContratoClienteRow): string {
    switch (k) {
      case 'producto': return s.NombreOfertaCTF || '—';
      case 'cliente':  return s.RazonSocialTitularSuministro || c.RazonSocialCliente || c.NombreCliente || '—';
      case 'punto':    return `${s.CUPS || '—'} · ${fmtKwh(this.consumoServicio(s))}`;
      case 'docs':     return s.IdContratoFirmado ? 'Contrato firmado' : 'Sin contrato firmado';
      case 'incid':    { const i = this.incidenciasCache()[s.Id]; return Array.isArray(i) ? (i.length ? `${i.length} registradas` : 'Ninguna') : (c.TieneIncidencia ? 'Hay una abierta' : 'Sin incidencias'); }
      case 'facturas': { const f = this.facturasCache()[s.Id]; return Array.isArray(f) ? `${f.length}` : 'Consultar'; }
      default:         return this.siguiente(s, c).t;
    }
  }

  /** Cambia de apartado; Incidencias carga la lista al entrar. */
  goTab(k: string, s: ServicioListItem): void {
    if (k === 'incid') this.loadIncidencias(s.Id, s.CUPS ?? '');
    this.ptab.set(k);
  }
  pickSvc(i: number): void { this.svcIdx.set(i); this.ptab.set('resumen'); this.incidenceFormFor.set(null); }

  // ── Gas (Quixotic) ──
  readonly downloadingGas = signal(false);
  // La URL viene firmada con Content-Disposition attachment: el navegador la descarga.
  downloadContratoGas(c: ContratoClienteRow): void {
    if (!c.IdContratoQuixotic) return;
    this.downloadingGas.set(true);
    this.quixoticContracts.getDocument(c.IdContratoQuixotic).subscribe({
      next: doc => { this.downloadingGas.set(false); this.openUrl(doc.publicUrl, doc.fileName); },
      error: err => {
        this.downloadingGas.set(false);
        this.showFeedback('error', 'Contrato no disponible',
          err?.status === 404 ? 'Este contrato de gas aún no tiene documento en Quixotic.' : 'No se pudo obtener el contrato desde Quixotic.');
      },
    });
  }
  private openUrl(href: string, fileName: string): void {
    const a = document.createElement('a');
    a.href = href; a.download = fileName; a.rel = 'noopener noreferrer';
    a.click();
  }

  // Incidencia en un contrato de gas (solo Master): el colaborador la ve en «Incidencias».
  readonly gasTipos: TramitacionTipo[] = ['incidencia', 'activo', 'rechazado'];
  readonly gasFormOpen   = signal(false);
  readonly gasTipo       = signal<TramitacionTipo>('incidencia');
  readonly gasMotivo     = signal('');
  readonly gasDocumento  = signal('');
  readonly gasSubmitting = signal(false);

  openGasForm(): void {
    this.gasTipo.set('incidencia'); this.gasMotivo.set(''); this.gasDocumento.set('');
    this.gasFormOpen.set(true);
  }
  submitGasIncidencia(c: ContratoClienteRow): void {
    const motivo = this.gasMotivo().trim();
    const documentacion = this.gasDocumento().trim();
    if (!c.IdContratoQuixotic || this.gasSubmitting()) return;
    if (!motivo && !documentacion) { this.showFeedback('info', 'Faltan datos', 'Indique el motivo o el documento que falta.'); return; }
    this.gasSubmitting.set(true);
    this.tramitacion.crearGas(c.IdContratoQuixotic, { tipo: this.gasTipo(), motivo: motivo || undefined, documentacionNecesaria: documentacion || undefined }).subscribe({
      next: () => { this.gasSubmitting.set(false); this.gasFormOpen.set(false); this.showFeedback('info', 'Registrado', 'El colaborador lo verá en «Incidencias».'); },
      error: () => { this.gasSubmitting.set(false); this.showFeedback('error', 'No se pudo registrar', 'Inténtelo de nuevo.'); },
    });
  }

  readonly gasInvoices          = signal<QuixoticInvoice[]>([]);
  readonly loadingGasInvoices   = signal(false);
  readonly gasInvoicesError     = signal(false);
  readonly downloadingInvoiceId = signal<string | null>(null);

  private loadGasInvoices(idContratoQuixotic: string | null): void {
    this.gasInvoices.set([]);
    this.gasInvoicesError.set(false);
    if (!idContratoQuixotic) return;
    this.loadingGasInvoices.set(true);
    this.quixoticContracts.getInvoices(idContratoQuixotic).subscribe({
      next: rows => { this.gasInvoices.set(rows ?? []); this.loadingGasInvoices.set(false); this.cdr.markForCheck(); },
      error: () => { this.gasInvoicesError.set(true); this.loadingGasInvoices.set(false); this.cdr.markForCheck(); },
    });
  }
  downloadInvoiceGas(invoice: QuixoticInvoice): void {
    if (this.downloadingInvoiceId()) return;
    if (!invoice.pdfDocumentId) { this.showFeedback('error', 'Sin documento', 'Esta factura no tiene un PDF disponible.'); return; }
    this.downloadingInvoiceId.set(invoice.id);
    this.quixoticContracts.getInvoiceDocument(invoice.id).subscribe({
      next: doc => { this.downloadingInvoiceId.set(null); this.openUrl(doc.publicUrl, doc.fileName); },
      error: err => {
        this.downloadingInvoiceId.set(null);
        this.showFeedback('error', 'Factura no disponible', err?.error?.error ?? 'No se pudo obtener el documento de la factura.');
      },
    });
  }

  // ── Luz (Energy Expert) ──
  readonly downloadingFirmado = signal<number | null>(null);
  downloadContratoFirmado(s: ServicioListItem): void {
    this.downloadingFirmado.set(s.Id);
    this.contractService.downloadContratoFirmado(s.Id).subscribe({
      next: blob => { this.downloadingFirmado.set(null); saveBlob(blob, `contrato_firmado_${s.Id}.pdf`); },
      error: () => {
        this.downloadingFirmado.set(null);
        this.showFeedback('error', 'Descarga no disponible', 'No se pudo descargar el contrato firmado desde Energy Expert.');
      },
    });
  }

  /** Abre el comparador con CUPS, consumo y tarifa actual precargados. */
  renovar(s: ServicioListItem): void {
    this.router.navigate(['/dashboard/comparator'], {
      queryParams: { cups: s.CUPS, consumo: this.consumoServicio(s), tarifa: s.Tarifa, origin: 'renewal' },
    });
  }

  loadFacturas(s: ServicioListItem): void {
    const cache = this.facturasCache();
    if (cache[s.Id] && cache[s.Id] !== 'error') return;
    this.facturasCache.set({ ...cache, [s.Id]: 'loading' });
    this.contractService.getFacturasByContrato(s.CUPS).subscribe({
      next: raw => { this.facturasCache.set({ ...this.facturasCache(), [s.Id]: this.normalizeFacturas(raw) }); this.cdr.markForCheck(); },
      error: () => { this.facturasCache.set({ ...this.facturasCache(), [s.Id]: 'error' }); this.cdr.markForCheck(); },
    });
  }
  private normalizeFacturas(raw: unknown): InvoiceRow[] {
    // El backend devuelve el JSON de EE tal cual: array o {data:[]}.
    const arr = Array.isArray(raw)
      ? raw
      : (raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown[] }).data)) ? (raw as { data: unknown[] }).data : [];
    return arr.map((f: Record<string, unknown>) => ({
      id:           typeof f['Id']            === 'number' ? (f['Id'] as number) : 0,
      numero:       typeof f['NumeroFactura'] === 'string' ? (f['NumeroFactura'] as string) : null,
      fechaEmision: typeof f['FechaEmision']  === 'string' ? (f['FechaEmision'] as string) : null,
      fechaInicio:  typeof f['FechaInicio']   === 'string' ? (f['FechaInicio'] as string) : null,
      fechaFin:     typeof f['FechaFin']      === 'string' ? (f['FechaFin'] as string) : null,
      importe:      typeof f['Importe']       === 'number' ? (f['Importe'] as number) : null,
      consumoKwh:   typeof f['ConsumoKwh']    === 'number' ? (f['ConsumoKwh'] as number) : null,
      idArchivo:    typeof f['IdArchivo']     === 'number' ? (f['IdArchivo'] as number) : null,
    }));
  }
  downloadFactura(idArchivo: number): void {
    this.contractService.getContratoArchivo(idArchivo).subscribe({
      next: blob => saveBlob(blob, `factura_${idArchivo}.pdf`),
      error: () => this.showFeedback('error', 'Descarga no disponible', 'No se pudo descargar la factura.'),
    });
  }

  private loadIncidencias(idContrato: number, cups: string): void {
    const cache = this.incidenciasCache();
    if (Array.isArray(cache[idContrato]) || cache[idContrato] === 'loading') return;
    if (!cups) { this.incidenciasCache.set({ ...cache, [idContrato]: [] }); return; }
    this.incidenciasCache.set({ ...cache, [idContrato]: 'loading' });
    this.incidenceService.listByCups(cups).subscribe({
      next: items => { this.incidenciasCache.set({ ...this.incidenciasCache(), [idContrato]: items }); this.cdr.markForCheck(); },
      error: () => { this.incidenciasCache.set({ ...this.incidenciasCache(), [idContrato]: 'error' }); this.cdr.markForCheck(); },
    });
  }

  openIncidenceForm(idContrato: number): void {
    this.incidenceFormFor.set(idContrato);
    this.newIncidenceType.set('ErrorFacturacion');
    this.newIncidenceDescription.set('');
    this.faltaDocumentacion.set('');
  }
  cancelIncidenceForm(): void { this.incidenceFormFor.set(null); }

  submitIncidence(idContrato: number): void {
    if (this.isFaltaType()) { this.submitFalta(idContrato); return; }
    const description = this.newIncidenceDescription().trim();
    if (!description) { this.showFeedback('info', 'Faltan datos', 'Escriba un comentario para la incidencia.'); return; }
    const s = this.services().find(x => x.Id === idContrato);
    const cups = s?.CUPS ?? '';
    const clienteNombre = this.client()?.NombreCliente ?? '';
    if (!cups || !clienteNombre) { this.showFeedback('error', 'Datos incompletos', 'Falta CUPS o nombre de cliente para crear la incidencia.'); return; }
    this.submittingIncidence.set(true);
    this.incidenceService.create({
      cups, clienteNombre, clienteNif: this.client()?.NIF ?? null, type: this.newIncidenceType() as never, description,
    }).subscribe({
      next: created => {
        const cache = this.incidenciasCache();
        const existing = Array.isArray(cache[idContrato]) ? (cache[idContrato] as Incidence[]) : [];
        this.incidenciasCache.set({ ...cache, [idContrato]: [created, ...existing] });
        this.incidenceFormFor.set(null);
        this.submittingIncidence.set(false);
        this.cdr.markForCheck();
      },
      error: () => { this.submittingIncidence.set(false); this.showFeedback('error', 'Error', 'No se pudo crear la incidencia.'); },
    });
  }
  private submitFalta(idContrato: number): void {
    const motivo = this.newIncidenceDescription().trim();
    const documentacion = this.faltaDocumentacion().trim();
    if (!motivo && !documentacion) { this.showFeedback('info', 'Faltan datos', 'Indique el motivo o el documento que falta.'); return; }
    this.submittingIncidence.set(true);
    this.tramitacion.crear({
      idServicio: idContrato, tipo: this.newIncidenceType().slice('tram:'.length) as TramitacionTipo,
      motivo: motivo || undefined, documentacionNecesaria: documentacion || undefined,
    }).subscribe({
      next: () => { this.submittingIncidence.set(false); this.incidenceFormFor.set(null); this.showFeedback('info', 'Registrado', 'El colaborador lo verá en «Incidencias».'); },
      error: () => { this.submittingIncidence.set(false); this.showFeedback('error', 'No se pudo registrar', 'Inténtelo de nuevo.'); },
    });
  }

  closeIncidence(inc: Incidence): void {
    if (!this.isMaster()) return;
    this.closeIncidenceTarget.set(inc);
    this.closeIncidenceNote.set('');
  }
  cancelCloseIncidence(): void {
    if (this.submittingCloseIncidence()) return;
    this.closeIncidenceTarget.set(null);
    this.closeIncidenceNote.set('');
  }
  confirmCloseIncidence(): void {
    const inc = this.closeIncidenceTarget();
    if (!inc || this.submittingCloseIncidence()) return;
    const note = this.closeIncidenceNote().trim();
    this.submittingCloseIncidence.set(true);
    this.incidenceService.close(inc.id, note ? { resolutionNote: note } : {}).subscribe({
      next: updated => {
        // Se busca la incidencia por id en todas las cachés.
        const next: Record<number, Incidence[] | 'loading' | 'error'> = { ...this.incidenciasCache() };
        for (const key of Object.keys(next)) {
          const id = Number(key); const list = next[id];
          if (Array.isArray(list) && list.some(i => i.id === inc.id)) next[id] = list.map(i => i.id === updated.id ? updated : i);
        }
        this.incidenciasCache.set(next);
        this.submittingCloseIncidence.set(false);
        this.closeIncidenceTarget.set(null);
        this.closeIncidenceNote.set('');
        this.cdr.markForCheck();
      },
      error: () => { this.submittingCloseIncidence.set(false); this.showFeedback('error', 'Error', 'No se pudo cerrar la incidencia. Reintente más tarde.'); },
    });
  }

  // ── Edición antes de firma (ventana emergente) ──
  openEdit(s: ServicioListItem): void {
    this.editEmailFacturacion.set(s.EmailFacturacion ?? '');
    this.editIban.set(s.CodigoCuentaDomiciliacion ?? '');
    this.editingServicioId.set(s.Id);
  }
  cancelEdit(): void {
    if (this.submittingEdit()) return;
    this.editingServicioId.set(null);
    this.editEmailFacturacion.set('');
    this.editIban.set('');
  }
  /** Esc o clic fuera: no se cierra mientras se guarda. */
  onEditCancel(ev: Event): void { ev.preventDefault(); this.cancelEdit(); }

  submitEdit(s: ServicioListItem): void {
    const idCliente = s.IdCliente;
    if (!idCliente) {
      this.showFeedback('error', 'No se puede editar', 'Falta el identificador del cliente. Vuelva a abrir el contrato e inténtelo de nuevo.');
      return;
    }
    const patch: Record<string, string | null> = {};
    const newEmail = this.editEmailFacturacion().trim();
    const newIban  = this.editIban().trim().replace(/\s+/g, '').toUpperCase();
    if (newEmail !== (s.EmailFacturacion ?? '').trim()) patch['EmailFacturacion'] = newEmail || null;
    if (newIban !== (s.CodigoCuentaDomiciliacion ?? '').trim().replace(/\s+/g, '').toUpperCase()) patch['CodigoCuentaDomiciliacion'] = newIban || null;
    if (Object.keys(patch).length === 0) { this.cancelEdit(); return; }

    this.submittingEdit.set(true);
    this.contractService.patchCliente(String(idCliente), patch).subscribe({
      next: () => {
        this.services.update(list => list.map(x => x.Id === s.Id ? { ...x, EmailFacturacion: newEmail, CodigoCuentaDomiciliacion: newIban } : x));
        this.submittingEdit.set(false);
        this.editingServicioId.set(null);
        this.cdr.markForCheck();
      },
      error: () => { this.submittingEdit.set(false); this.showFeedback('error', 'No se pudo guardar', 'No se pudieron guardar los cambios. Reintente más tarde.'); },
    });
  }
}

interface InvoiceRow {
  id:           number;
  numero:       string | null;
  fechaEmision: string | null;
  fechaInicio:  string | null;
  fechaFin:     string | null;
  importe:      number | null;
  consumoKwh:   number | null;
  idArchivo:    number | null;
}
