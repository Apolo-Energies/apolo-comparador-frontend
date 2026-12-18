import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component,
  computed, effect, inject, input, output, signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Drawer } from 'primeng/drawer';
import { Dialog } from 'primeng/dialog';
import { MessageService } from 'primeng/api';
import {
  ApoloIcons, DateIcon, HomeIcon, InfoIcon, LightningIcon,
  NoteIcon, UiIconSource, UserSimpleIcon, XIcon,
} from '@apolo-energies/icons';
import { AuthService } from '@apolo-energies/auth';
import { ContratoClienteRow } from '../../../../../../core/models/contrato.model';
import { ServicioListItem } from '../../../../../../core/models/servicio.model';
import { ContractService } from '../../../../../../core/services/contract.service';
import { QuixoticContractService } from '../../../../../../core/services/quixotic-contract.service';
import { QuixoticInvoice } from '../../../../../../core/models/quixotic-contract.model';
import { IncidenceService, Incidence, IncidenceType, INCIDENCE_TYPES, INCIDENCE_TYPE_LABELS, INCIDENCE_STATUS_LABELS } from '../../../../../../core/services/incidence.service';
import { TRAMITACION_TIPO_LABELS, TramitacionService, TramitacionTipo } from '../../../../../../core/services/tramitacion.service';
import { BrandLoaderComponent } from '../../../../../../shared/components/brand-loader/brand-loader.component';
import { calcDias, dedupeServiciosByCups, estadoCls, estadoLabel, fmtDate, fmtKwh, isEstadoPendiente, isEstadoTerminado } from '../../contracts-utils';
import { getUserRoles } from '../../../../../../core/helpers/auth.utils';
import { PillComponent, toneOf } from '../../../../../../shared/ui/pill/pill';
import { EnergyPillComponent } from '../../../../../../shared/ui/pill/energy-pill';

@Component({
  selector: 'app-contract-detail-drawer',
  standalone: true,
  imports: [CommonModule, FormsModule, Drawer, Dialog, ApoloIcons, BrandLoaderComponent, PillComponent, EnergyPillComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './contract-detail-drawer.html',
  styleUrl: './contract-detail-drawer.scss',
})
export class ContractDetailDrawerComponent {
  readonly client = input<ContratoClienteRow | null>(null);

  readonly closed = output<void>();
  /** Cómo se abre la ficha: página propia, ventana centrada, desplegada en la fila o panel lateral. */
  readonly mode    = input<'pagina' | 'modal' | 'fila' | 'lateral'>('lateral');
  readonly pos     = input<string>('');
  readonly hasPrev = input(false);
  readonly hasNext = input(false);
  readonly prev = output<void>();
  readonly next = output<void>();
  readonly wide = computed(() => this.mode() !== 'lateral');
  readonly bodyV = computed(() => (this.wide() ? 'w' : this.dv()));
  readonly wTabs = [{ k: 'cliente', l: 'Datos del cliente' }, { k: 'consumos', l: 'Consumos' }, { k: 'precios', l: 'Precios' }, { k: 'comisiones', l: 'Comisiones' }, { k: 'facturas', l: 'Facturas' }];
  readonly wtab = signal('cliente');

  // ── Ficha como página: versiones para elegir (Javi, 18-12-2026) ──
  // Javi eligió «Pestañas» y luego la variante «Lateral» (18-12-2026); pidió 4 versiones de esa.
  readonly pvs = [{ id: 'l1', l: 'Menú con datos' }, { id: 'l2', l: 'Cabecera en el menú' }, { id: 'l3', l: 'Menú por grupos' }, { id: 'l4', l: 'Menú a la derecha' }];
  // Javi se quedó con «Menú con datos» (18-12-2026): versión fija, sin selector.
  readonly pv = signal('l1');
  // Versiones del encabezado (Javi pidió varias, 18-12-2026)
  readonly hvs = [{ id: 'h1', l: 'Actual' }, { id: 'h2', l: 'Con datos' }, { id: 'h3', l: 'Con etiquetas' }, { id: 'h4', l: 'Con cifras' }];
  readonly hv = signal((() => { try { const v = localStorage.getItem('apolo-ficha-cabecera'); return v && /^h[1-4]$/.test(v) ? v : 'h1'; } catch { return 'h1'; } })());
  setHv(v: string): void { this.hv.set(v); try { localStorage.setItem('apolo-ficha-cabecera', v); } catch { /* sin almacenamiento */ } }
  iniciales(n: string | null | undefined): string {
    const w = (n || '').replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(x => x && !/^(de|la|el|y|del|cdad|cp|sl|sa)$/i.test(x));
    return ((w[0]?.[0] ?? '') + (w[1]?.[0] ?? '')).toUpperCase() || '·';
  }
  fdate(v: string | null | undefined): string { return v ? fmtDate(v) : '—'; }
  setPv(v: string): void { this.pv.set(v); try { localStorage.setItem('apolo-ficha-pagina3', v); } catch { /* sin almacenamiento */ } }
  readonly ptabs = [{ k: 'resumen', l: 'Resumen' }, { k: 'producto', l: 'Producto, precios y margen' }, { k: 'cliente', l: 'Datos del cliente' }, { k: 'punto', l: 'Punto de suministro' }, { k: 'docs', l: 'Documentación' }, { k: 'facturas', l: 'Facturas' }, { k: 'incid', l: 'Incidencias' }];
  readonly ptab = signal('resumen');
  /** Dato corto junto a cada pestaña (variantes Lateral y Por bloques). */
  tabMeta(k: string, s: ServicioListItem, c: ContratoClienteRow): string {
    switch (k) {
      case 'producto':   return s.NombreOfertaCTF || '—';
      case 'suministro': return fmtKwh(this.consumoServicio(s));
      case 'cliente':    return s.RazonSocialTitularSuministro || c.RazonSocialCliente || c.NombreCliente || '—';
      case 'punto':      return `${s.CUPS || '—'} · ${fmtKwh(this.consumoServicio(s))}`;
      case 'docs':       return `${this.docsOk(s, c)} de ${this.docs(s, c).length}`;
      case 'incid':      { const i = this.incidenciasCache()[s.Id]; return Array.isArray(i) ? (i.length ? `${i.length} registradas` : 'Ninguna') : (c.TieneIncidencia ? 'Hay una abierta' : 'Sin incidencias'); }
      case 'facturas':   { const f = this.facturasCache()[s.Id]; return Array.isArray(f) ? `${f.length}` : 'Consultar'; }
      default:           return this.siguiente(s, c).t;
    }
  }
  readonly pgrupos = [{ l: 'Contrato', k: ['resumen', 'producto', 'incid'] }, { l: 'Cliente', k: ['cliente', 'punto', 'docs', 'facturas'] }];
  /** Potencias en una línea: «P1 3,3 · P2 3,3 kW» o «Sin informar». */
  potLinea(f: { p: string; kw: number | null }[]): string {
    const r = f.filter(x => x.kw);
    return r.length ? r.map(x => `${x.p} ${this.fmtNum(x.kw!)}`).join(' · ') + ' kW' : 'Sin informar';
  }
  junta(...v: (string | null | undefined)[]): string { return v.filter(Boolean).join(' ') || '—'; }
  tabL(k: string): string { return this.ptabs.find(t => t.k === k)?.l ?? k; }
  /** Semáforo de cada apartado: verde si está completo, ámbar si falta algo. */
  tabTone(k: string, s: ServicioListItem, c: ContratoClienteRow): 'ok' | 'warn' | 'bad' | 'mute' {
    switch (k) {
      case 'resumen': return this.siguiente(s, c).tone;
      case 'incid':   return c.TieneIncidencia ? 'bad' : 'ok';
      case 'docs':    return this.docsOk(s, c) === this.docs(s, c).length ? 'ok' : 'warn';
      case 'cliente': return s.EmailFacturacion && s.CodigoCuentaDomiciliacion ? 'ok' : 'warn';
      case 'producto': return s.NombreOfertaCTF && this.periodos(s).length ? 'ok' : 'warn';
      case 'suministro': return this.periodos(s).length ? 'ok' : 'warn';
      case 'punto':      return s.CUPS && s.DireccionSuministro ? 'ok' : 'warn';
      default: return 'mute';
    }
  }
  readonly ptabIc: Record<string, string> = {
    resumen: 'M4 13h6V4H4zM14 20h6v-9h-6zM14 4v3h6V4zM4 20h6v-3H4z',
    producto: 'M20 7 12 3 4 7v10l8 4 8-4zM4 7l8 4 8-4M12 11v10',
    suministro: 'M13 2 4 14h7l-1 8 9-12h-7z',
    cliente: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    punto: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    docs: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4',
    incid: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
    facturas: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  };
  readonly svc = computed(() => this.services()[0] ?? null);

  /** Potencia contratada por periodo junto al consumo y los precios. */
  filasP(s: ServicioListItem): { p: string; consumo: number | null; kw: number | null; energia: number | null; potencia: number | null }[] {
    const kw = [s.PotenciaP1, s.PotenciaP2, s.PotenciaP3, s.PotenciaP4, s.PotenciaP5, s.PotenciaP6];
    const base = this.periodos(s);
    const rows = [1, 2, 3, 4, 5, 6].map(i => {
      const r = base.find(x => x.p === `P${i}`);
      return { p: `P${i}`, consumo: r?.consumo ?? null, kw: kw[i - 1] ?? null, energia: r?.energia ?? null, potencia: r?.potencia ?? null };
    });
    return rows.filter(r => r.consumo || r.kw || r.energia || r.potencia);
  }
  /** Abre edición o incidencias y baja hasta ellas. */
  /** Cambia de apartado; Incidencias carga la lista al entrar y la cierra al salir. */
  goTab(k: string, s: ServicioListItem): void {
    const abierta = this.expandedIncidencias() === s.Id;
    if (k === 'incid' && !abierta) this.toggleIncidencias(s.Id);
    if (k !== 'incid' && abierta) this.toggleIncidencias(s.Id);
    this.ptab.set(k);
  }
  fpPanel(kind: 'edit' | 'inc', s: ServicioListItem): void {
    if (kind === 'inc') { this.goTab('incid', s); return; }
    this.toggleEdit(s);
    setTimeout(() => document.querySelector('.fp-panels > *')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }
  /** Fee (indexado) o precio de energía medio, en €/MWh, de los periodos con valor. */
  feeMwh(s: ServicioListItem): number | null {
    const v = this.periodos(s).map(r => r.energia).filter((x): x is number => !!x);
    if (!v.length) return null;
    return (v.reduce((a, b) => a + b, 0) / v.length) * 10; // c€/kWh → €/MWh
  }
  feeIgual(s: ServicioListItem): boolean { const v = this.periodos(s).map(r => r.energia).filter(x => !!x); return v.every(x => x === v[0]); }
  margenMwh(s: ServicioListItem): number | null {
    const mwh = this.consumoServicio(s) / 1000;
    return mwh > 0 && s.ImporteBaseComisiones ? s.ImporteBaseComisiones / mwh : null;
  }
  fmtNum(v: number | null, d = 2): string { return v === null ? '—' : v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  esEmpresa(nif: string | null | undefined): boolean { return /^[ABCDEFGHJNPQRSUVW]/i.test((nif ?? '').trim()); }
  /** Documentación que pide un contrato según sea empresa o particular. Solo el contrato firmado tiene registro hoy. */
  docs(s: ServicioListItem, c: ContratoClienteRow): { l: string; d: string; ok: boolean; firmado?: boolean }[] {
    const nif = s.NIFTitularSuministro || c.NIF;
    const base = this.esEmpresa(nif)
      ? [{ l: 'CIF de la empresa', d: 'Tarjeta de identificación fiscal' }, { l: 'Escritura y poderes', d: 'Constitución y poderes del firmante' },
         { l: 'DNI del administrador', d: 'Por las dos caras' }]
      : [{ l: 'DNI o NIE del titular', d: 'Por las dos caras' }];
    return [
      ...base.map(x => ({ ...x, ok: false })),
      { l: 'Titularidad de la cuenta', d: 'Certificado o recibo del banco', ok: false },
      { l: 'Última factura', d: 'De la comercializadora anterior', ok: false },
      { l: 'Contrato firmado', d: s.IdContratoFirmado ? 'PDF disponible' : 'Aún sin firmar', ok: !!s.IdContratoFirmado, firmado: true },
    ];
  }
  docsOk(s: ServicioListItem, c: ContratoClienteRow): number { return this.docs(s, c).filter(d => d.ok).length; }
  conKw(f: { kw: number | null }[]): boolean { return f.some(r => !!r.kw); }
  fmtKw(v: number | null): string { return v ? `${v.toLocaleString('es-ES', { maximumFractionDigits: 3 })} kW` : '—'; }
  pagoLabel(t: string | null | undefined): string {
    const m: Record<string, string> = { D: 'Domiciliación', T: 'Transferencia', R: 'Recibo' };
    return t ? (m[t.toUpperCase()] ?? t) : '—';
  }
  firmaLabel(f: string | null | undefined): string {
    return ({ firmado: 'Firmado', pendiente: 'Pendiente de firma', expirado: 'Firma caducada', cancelado: 'Firma cancelada' } as Record<string, string>)[f ?? ''] ?? 'Sin firma';
  }

  /** Qué toca hacer con el contrato ahora, en una frase. */
  siguiente(s: ServicioListItem, c: ContratoClienteRow): { t: string; d: string; tone: 'ok' | 'warn' | 'bad' | 'mute' } {
    const e = (s.Estado ?? '').toUpperCase();
    const dias = this.diasBaja(s);
    if (c.TieneIncidencia) return { t: 'Tiene una incidencia abierta', d: 'Revísala en Incidencias para que el contrato pueda seguir.', tone: 'bad' };
    if (c.EstadoFirma === 'expirado') return { t: 'La firma ha caducado', d: 'Hay que volver a enviar el contrato al cliente para que lo firme.', tone: 'bad' };
    if (e === 'PARA_FIRMA' || c.EstadoFirma === 'pendiente') return { t: 'Esperando la firma del cliente', d: 'Cuando firme, el contrato pasará a tramitarse.', tone: 'warn' };
    if (e === 'PARA_TRAMITAR') return { t: 'Listo para tramitar', d: 'Firmado. Falta enviarlo a la distribuidora.', tone: 'warn' };
    if (e === 'PREVIO' || e === 'PARA_ESTUDIO') return { t: 'En estudio', d: 'Aún no se ha enviado a firma.', tone: 'warn' };
    if (e === 'VALIDO' || e === 'CONFIRMADO') return { t: 'Validado, pendiente de activar', d: 'La distribuidora lo ha aceptado. Se activará en la fecha de inicio.', tone: 'ok' };
    if (e === 'ACTIVO' || e === 'F' || e === 'A' || e === 'RENOVADO' || e === 'R') {
      if (dias !== null && dias >= 0 && dias <= 60) return { t: `Vence en ${dias} días`, d: 'Buen momento para ofrecer la renovación.', tone: 'warn' };
      return { t: 'Activo', d: s.FechaFin ? `En vigor hasta el ${fmtDate(s.FechaFin)}${s.Renovacion ? ', con renovación automática' : ''}.` : 'Contrato en vigor.', tone: 'ok' };
    }
    if (e === 'KO' || e === 'DESESTIMADO' || e === 'ANULADO' || e === 'RECHAZADO' || e === 'C') return { t: 'Rechazado', d: 'No llegó a activarse. Revisa las incidencias para saber el motivo.', tone: 'bad' };
    if (e === 'BAJA' || e === 'FINALIZADO' || e === 'B') return { t: 'De baja', d: s.FechaFin ? `Terminó el ${fmtDate(s.FechaFin)}.` : 'El contrato ya no está en vigor.', tone: 'mute' };
    return { t: estadoLabel(s.Estado), d: '', tone: 'mute' };
  }

  /** Pasos del contrato, de la creación a la baja. */
  pasos(s: ServicioListItem, c: ContratoClienteRow): { l: string; f: string; on: boolean; now: boolean }[] {
    const e = (s.Estado ?? '').toUpperCase();
    const firmado = c.EstadoFirma === 'firmado' || ['PARA_TRAMITAR', 'VALIDO', 'CONFIRMADO', 'ACTIVO', 'RENOVADO', 'BAJA', 'FINALIZADO', 'F', 'A', 'R', 'B'].includes(e);
    const activo = ['ACTIVO', 'RENOVADO', 'BAJA', 'FINALIZADO', 'F', 'A', 'R', 'B'].includes(e);
    const fin = ['BAJA', 'FINALIZADO', 'B'].includes(e);
    const out = [
      { l: 'Creado', f: c.FechaCreacion ? fmtDate(c.FechaCreacion.slice(0, 10)) : '—', on: true, now: false },
      { l: firmado ? 'Firmado' : this.firmaLabel(c.EstadoFirma), f: firmado ? '' : 'Pendiente', on: firmado, now: !firmado },
      { l: 'Validado por la distribuidora', f: '', on: activo || ['VALIDO', 'CONFIRMADO'].includes(e), now: firmado && !activo && !['VALIDO', 'CONFIRMADO'].includes(e) },
      { l: 'Inicio del suministro', f: s.FechaInicio ? fmtDate(s.FechaInicio) : 'Sin fecha', on: activo, now: ['VALIDO', 'CONFIRMADO'].includes(e) },
      { l: fin ? 'Baja' : 'Fin de contrato', f: s.FechaFin ? fmtDate(s.FechaFin) : 'Sin fecha', on: fin, now: activo && !fin },
    ];
    if (['KO', 'DESESTIMADO', 'ANULADO', 'RECHAZADO', 'C'].includes(e)) return [out[0], { l: estadoLabel(s.Estado), f: s.FechaEstado ? fmtDate(s.FechaEstado) : '', on: true, now: true }];
    return out;
  }
  diasBaja(s: ServicioListItem): number | null { return s.FechaFin ? calcDias(s.FechaFin) : null; }
  readonly abs = Math.abs;
  topPeriodo(rows: { p: string; consumo: number | null }[]): string {
    const t = [...rows].sort((a, b) => (b.consumo ?? 0) - (a.consumo ?? 0))[0];
    return t?.consumo ? t.p : '—';
  }
  readonly drawerCls = computed(() => this.mode() === 'pagina' ? 'contract-drawer cd-page'
    : this.mode() === 'modal' ? 'contract-drawer cd-modal' : 'contract-drawer w-screen md:!w-[55vw] md:!max-w-3xl');

  private contractService  = inject(ContractService);
  private quixoticContracts = inject(QuixoticContractService);
  private incidenceService = inject(IncidenceService);
  private tramitacion      = inject(TramitacionService);
  private auth             = inject(AuthService);
  private router           = inject(Router);
  private cdr              = inject(ChangeDetectorRef);
  private toast            = inject(MessageService);

  readonly visible  = signal(false);
  readonly services = signal<ServicioListItem[]>([]);
  readonly loading  = signal(false);

  // Por-servicio: cuál está expandido para facturas / incidencias y su cache.
  readonly expandedFacturas    = signal<number | null>(null);
  readonly expandedIncidencias = signal<number | null>(null);
  readonly facturasCache       = signal<Record<number, InvoiceRow[] | 'loading' | 'error'>>({});
  readonly incidenciasCache    = signal<Record<number, Incidence[] | 'loading' | 'error'>>({});

  // Formulario de nueva incidencia (solo abierto para 1 servicio a la vez).
  readonly incidenceFormFor = signal<number | null>(null);
  readonly newIncidenceType = signal<string>('ErrorFacturacion');
  readonly newIncidenceDescription = signal<string>('');
  readonly submittingIncidence = signal(false);

  // Solo editable en estado 'P' (pendiente de firma). Limitado a email de facturación e
  // IBAN — es lo único que patchCliente de EE deja tocar.
  readonly editingServicioId       = signal<number | null>(null);
  readonly editEmailFacturacion    = signal<string>('');
  readonly editIban                = signal<string>('');
  readonly submittingEdit          = signal(false);

  readonly closeIncidenceTarget     = signal<Incidence | null>(null);
  readonly closeIncidenceNote       = signal<string>('');
  readonly submittingCloseIncidence = signal(false);

  private showFeedback(kind: 'error' | 'info', title: string, message: string): void {
    this.toast.add({
      severity: kind === 'error' ? 'error' : 'info',
      summary:  title,
      detail:   message,
      life:     4500,
    });
  }

  // Contratos aún en tramitación (previo, para firma, para tramitar…).
  isEditableEstado(estado: string | null | undefined): boolean {
    return isEstadoPendiente(estado);
  }

  // Tarjetas de servicio plegables: con varios servicios solo el primero arranca abierto.
  readonly openServicios = signal<ReadonlySet<number>>(new Set());

  // ── Rediseño de la ficha: 3 versiones con selector (16-12-2026) ──
  readonly dvs = [{ id: '1', l: 'Ficha' }, { id: '2', l: 'Pestañas' }, { id: '3', l: 'Tarjeta' }];
  readonly dv = signal((() => { try { return localStorage.getItem('apolo-ficha-v') ?? '1'; } catch { return '1'; } })());
  setDv(v: string): void { this.dv.set(v); try { localStorage.setItem('apolo-ficha-v', v); } catch { /* sin almacenamiento */ } }
  readonly ddTabs = [{ k: 'tarifa', l: 'Tarifa y consumo' }, { k: 'datos', l: 'Datos' }, { k: 'doc', l: 'Contrato' }];
  private readonly tabs = signal<Record<number, string>>({});
  tabOf(id: number): string { return this.tabs()[id] ?? 'tarifa'; }
  setTab(id: number, k: string): void { this.tabs.update(t => ({ ...t, [id]: k })); }
  /** «4.26 MWh» → «4,26» y «MWh», para poner la cifra grande y la unidad pequeña. */
  kwhV(n: number | null | undefined): string { const t = fmtKwh(n ?? 0); return t === '—' ? '—' : t.split(' ')[0].replace('.', ','); }
  kwhU(n: number | null | undefined): string { const t = fmtKwh(n ?? 0); return t === '—' ? '' : t.split(' ')[1] ?? ''; }
  ini(name: string | null | undefined): string {
    const w = (name ?? '').replace(/[^A-Za-zÀ-ÿ0-9 ]/g, ' ').split(/\s+/).filter(x => x.length > 1 && !/^(CC|PP|SL|SA|DE|LA|EL|Y)$/i.test(x));
    return ((w[0]?.[0] ?? '') + (w[1]?.[0] ?? '')).toUpperCase() || '·';
  }
  barPct(rows: { consumo: number | null }[], v: number | null): number {
    const max = Math.max(0, ...rows.map(r => r.consumo ?? 0)); return max && v ? Math.max(2, (v / max) * 100) : 0;
  }
  /** Parte transcurrida de la vigencia, 0–100. */
  vigPct(s: ServicioListItem): number {
    const a = s.FechaInicio ? Date.parse(s.FechaInicio) : NaN, b = s.FechaFin ? Date.parse(s.FechaFin) : NaN;
    if (isNaN(a) || isNaN(b) || b <= a) return 0;
    return Math.min(100, Math.max(0, ((Date.now() - a) / (b - a)) * 100));
  }

  isServicioOpen(id: number): boolean {
    return this.openServicios().has(id);
  }

  toggleServicio(id: number): void {
    this.openServicios.update(set => toggleInSet(set, id));
  }

  // Solo contratos vigentes que vencen en los próximos 60 días.
  canRenovar(s: ServicioListItem): boolean {
    if (isEstadoTerminado(s.Estado)) return false;
    const dias = calcDias(s.FechaFin);
    return dias !== null && dias >= 0 && dias <= 60;
  }

  // En indexados EE informa el fee sobre el índice, no un precio final de energía.
  esIndexado(s: ServicioListItem): boolean {
    return (s.TipoPrecioOfertaCTF ?? '').toUpperCase() === 'I';
  }

  readonly incidenceTypes = INCIDENCE_TYPES;
  readonly incidenceTypeLabels = INCIDENCE_TYPE_LABELS;
  readonly incidenceChangeTypes: IncidenceType[] = ['CambioPotencia', 'CambioTitularidad', 'CambioCuentaBancaria', 'CambioOferta', 'BajaPorCese'];
  readonly incidenceProblemTypes: IncidenceType[] = ['ErrorFacturacion', 'Otra'];

  // Texto de ayuda del campo descripción según el tipo elegido.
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
  readonly incidenceStatusLabels = INCIDENCE_STATUS_LABELS;

  readonly isMaster = () => getUserRoles(this.auth.currentUser()).includes('Master');

  // Tipos de "qué falta" (Master): van en el mismo formulario de incidencias con valor 'tram:<tipo>'
  // y se guardan como tramitación, que el colaborador ve en "En tramitación".
  readonly faltaTipos: TramitacionTipo[] = ['activo', 'rechazado'];
  readonly faltaTipoLabels = TRAMITACION_TIPO_LABELS;
  readonly faltaDocumentacion = signal('');
  readonly isFaltaType = computed(() => this.newIncidenceType().startsWith('tram:'));

  readonly iconClose:  UiIconSource = { type: 'apolo', icon: XIcon,          size: 16 };
  readonly iconInfo:   UiIconSource = { type: 'apolo', icon: InfoIcon,       size: 14 };
  readonly iconDate:   UiIconSource = { type: 'apolo', icon: DateIcon,       size: 14 };
  readonly iconUser:   UiIconSource = { type: 'apolo', icon: UserSimpleIcon, size: 14 };
  readonly iconHome:   UiIconSource = { type: 'apolo', icon: HomeIcon,       size: 14 };
  readonly iconBolt:   UiIconSource = { type: 'apolo', icon: LightningIcon,  size: 14 };
  readonly iconNote:   UiIconSource = { type: 'apolo', icon: NoteIcon,       size: 14 };

  readonly estadoCls   = estadoCls;
  readonly toneOf      = toneOf;
  readonly estadoLabel = estadoLabel;
  readonly fmtDate     = fmtDate;
  readonly fmtKwh      = fmtKwh;
  readonly calcDias    = calcDias;

  constructor() {
    effect(() => {
      const c = this.client();
      if (c) {
        this.visible.set(true);
        if (c.Origen === 'quixotic') {
          // Gas (Quixotic): no hay servicios de EE; cargamos sus facturas desde Quixotic.
          this.services.set([]);
          this.loadGasInvoices(c.IdContratoQuixotic ?? null);
        } else {
          // Si la fila trae 1 CUPS, filtramos para no mostrar los demás servicios del cliente.
          const singleCups = c.CUPS.length === 1 ? c.CUPS[0] : undefined;
          this.loadServices(c.IdCliente, singleCups);
        }
      } else {
        this.visible.set(false);
        this.services.set([]);
        this.gasInvoices.set([]);
      }
    });
  }

  private loadServices(idCliente: number, cups?: string) {
    if (!idCliente || idCliente <= 0) {
      this.services.set([]);
      return;
    }
    this.loading.set(true);
    this.contractService.getServiciosByCliente(idCliente, 100, cups).subscribe({
      next: rows => {
        const services = dedupeServiciosByCups(rows);
        this.services.set(services);
        this.openServicios.set(new Set(services.length > 0 ? [services[0].Id] : []));
        this.loading.set(false);
        this.cdr.markForCheck();
      },
      error: () => {
        this.services.set([]);
        this.loading.set(false);
        this.cdr.markForCheck();
      },
    });
  }

  onVisibleChange(open: boolean) {
    if (!open) this.closed.emit();
  }

  closeDrawer() {
    this.closed.emit();
  }

  /**
   * Periodos P1–P6 con precio o consumo informado (los que EE deja a 0 en todo se ocultan:
   * una 2.0TD solo usa P1–P3). La API de EE solo expone el precio final por periodo,
   * en c€/kWh (energía) y c€/kW·día (potencia); los consumos por periodo vienen en MWh.
   */
  periodos(s: ServicioListItem): { p: string; energia: number | null; potencia: number | null; consumo: number | null }[] {
    const energia  = [s.PrecioEnergiaP1, s.PrecioEnergiaP2, s.PrecioEnergiaP3, s.PrecioEnergiaP4, s.PrecioEnergiaP5, s.PrecioEnergiaP6];
    const potencia = [s.PrecioPotenciaP1, s.PrecioPotenciaP2, s.PrecioPotenciaP3, s.PrecioPotenciaP4, s.PrecioPotenciaP5, s.PrecioPotenciaP6];
    const consumo  = [s.ConsumoAnualP1, s.ConsumoAnualP2, s.ConsumoAnualP3, s.ConsumoAnualP4, s.ConsumoAnualP5, s.ConsumoAnualP6];
    return energia
      .map((_, i) => ({
        p:        `P${i + 1}`,
        energia:  energia[i]  ?? null,
        potencia: potencia[i] ?? null,
        consumo:  consumo[i] ? consumo[i] * 1000 : null, // MWh → kWh
      }))
      .filter(r => !!r.energia || !!r.potencia || !!r.consumo);
  }

  /** EE envía el tipo de precio como letra. */
  tipoPrecioLabel(code: string | null | undefined): string {
    const labels: Record<string, string> = { F: 'Fijo', I: 'Indexado', M: 'Mixto' };
    return code ? (labels[code.toUpperCase()] ?? code) : '—';
  }

  fmtPrecio(v: number | null): string {
    return v ? v.toLocaleString('es-ES', { minimumFractionDigits: 4, maximumFractionDigits: 6 }) : '—';
  }

  localizacion(s: ServicioListItem): string {
    const parts = [s.PoblacionSuministro, s.ProvinciaSuministro].filter(Boolean);
    return parts.join(', ') || s.DireccionSuministro || '—';
  }

  /**
   * Consumo del servicio. Prioridad: consumo del contrato matcheado por CUPS
   * (autoritativo, alineado con `ConsumoTotal` del cliente) → campos del
   * servicio como fallback (que suelen tener valores muy pequeños o vacíos
   * porque EE los rellena inconsistentemente).
   */
  consumoServicio(s: ServicioListItem): number {
    const porCups = this.client()?.ConsumoPorCups ?? {};
    const fromContract = s.CUPS ? porCups[s.CUPS] : undefined;
    if (fromContract && fromContract > 0) return fromContract;
    // Los consumos del servicio de EE vienen en MWh → kWh.
    if (s.ConsumoAnualContrato)   return s.ConsumoAnualContrato * 1000;
    if (s.ConsumoAnualSuministro) return s.ConsumoAnualSuministro * 1000;
    const periodos = [
      s.ConsumoAnualP1, s.ConsumoAnualP2, s.ConsumoAnualP3,
      s.ConsumoAnualP4, s.ConsumoAnualP5, s.ConsumoAnualP6,
    ];
    return periodos.reduce((acc, v) => acc + (v ?? 0), 0) * 1000;
  }

  estadoEntries(bd: Record<string, number> | null | undefined): { estado: string; count: number }[] {
    return Object.entries(bd ?? {})
      .map(([estado, count]) => ({ estado, count }))
      .sort((a, b) => b.count - a.count);
  }

  trackByServicioId = (_: number, s: ServicioListItem) => s.Id;

  // ── Acciones sobre un servicio ──────────────────────────────────────────

  readonly downloadingGas = signal(false);

  // Contrato de gas (Quixotic): la URL viene firmada con Content-Disposition attachment, el navegador la descarga.
  downloadContratoGas(c: ContratoClienteRow): void {
    if (!c.IdContratoQuixotic) return;
    this.downloadingGas.set(true);
    this.quixoticContracts.getDocument(c.IdContratoQuixotic).subscribe({
      next: doc => {
        this.downloadingGas.set(false);
        const a = document.createElement('a');
        a.href = doc.publicUrl;
        a.download = doc.fileName;
        a.rel = 'noopener noreferrer';
        a.click();
      },
      error: err => {
        this.downloadingGas.set(false);
        this.showFeedback('error', 'Contrato no disponible',
          err?.status === 404 ? 'Este contrato de gas aún no tiene documento en Quixotic.'
                              : 'No se pudo obtener el contrato desde Quixotic.');
      },
    });
  }

  // ── Incidencia en un contrato de gas (solo Master) ────────────────────────
  // Mismo registro que en luz, enlazado al contrato de Quixotic; el colaborador lo ve en "Incidencias".
  readonly gasTipos: TramitacionTipo[] = ['incidencia', 'activo', 'rechazado'];
  readonly gasFormOpen   = signal(false);
  readonly gasTipo       = signal<TramitacionTipo>('incidencia');
  readonly gasMotivo     = signal('');
  readonly gasDocumento  = signal('');
  readonly gasSubmitting = signal(false);

  openGasForm(): void {
    this.gasTipo.set('incidencia');
    this.gasMotivo.set('');
    this.gasDocumento.set('');
    this.gasFormOpen.set(true);
  }

  submitGasIncidencia(c: ContratoClienteRow): void {
    const motivo = this.gasMotivo().trim();
    const documentacion = this.gasDocumento().trim();
    if (!c.IdContratoQuixotic || this.gasSubmitting()) return;
    if (!motivo && !documentacion) {
      this.showFeedback('info', 'Faltan datos', 'Indica el motivo o el documento que falta.');
      return;
    }
    this.gasSubmitting.set(true);
    this.tramitacion.crearGas(c.IdContratoQuixotic, {
      tipo: this.gasTipo(),
      motivo: motivo || undefined,
      documentacionNecesaria: documentacion || undefined,
    }).subscribe({
      next: () => {
        this.gasSubmitting.set(false);
        this.gasFormOpen.set(false);
        this.showFeedback('info', 'Registrado', 'El colaborador lo verá en "Incidencias".');
      },
      error: () => {
        this.gasSubmitting.set(false);
        this.showFeedback('error', 'No se pudo registrar', 'Inténtalo de nuevo.');
      },
    });
  }

  // ── Facturas del contrato de gas (Quixotic) ──────────────────────────────
  readonly gasInvoices        = signal<QuixoticInvoice[]>([]);
  readonly loadingGasInvoices = signal(false);
  readonly gasInvoicesError   = signal(false);
  readonly downloadingInvoiceId = signal<string | null>(null);

  private loadGasInvoices(idContratoQuixotic: string | null): void {
    this.gasInvoices.set([]);
    this.gasInvoicesError.set(false);
    if (!idContratoQuixotic) return;
    this.loadingGasInvoices.set(true);
    this.quixoticContracts.getInvoices(idContratoQuixotic).subscribe({
      next: rows => {
        this.gasInvoices.set(rows ?? []);
        this.loadingGasInvoices.set(false);
        this.cdr.markForCheck();
      },
      error: () => {
        this.gasInvoicesError.set(true);
        this.loadingGasInvoices.set(false);
        this.cdr.markForCheck();
      },
    });
  }

  // La URL de Quixotic viene firmada con Content-Disposition attachment → el navegador la descarga.
  downloadInvoiceGas(invoice: QuixoticInvoice): void {
    if (this.downloadingInvoiceId()) return;
    if (!invoice.pdfDocumentId) {
      this.showFeedback('error', 'Sin documento', 'Esta factura no tiene un PDF disponible.');
      return;
    }
    this.downloadingInvoiceId.set(invoice.id);
    this.quixoticContracts.getInvoiceDocument(invoice.id).subscribe({
      next: doc => {
        this.downloadingInvoiceId.set(null);
        const a = document.createElement('a');
        a.href = doc.publicUrl;
        a.download = doc.fileName;
        a.rel = 'noopener noreferrer';
        a.click();
      },
      error: err => {
        this.downloadingInvoiceId.set(null);
        this.showFeedback('error', 'Factura no disponible',
          err?.error?.error ?? 'No se pudo obtener el documento de la factura.');
      },
    });
  }

  readonly downloadingFirmado = signal<number | null>(null);

  downloadContratoFirmado(s: ServicioListItem): void {
    this.downloadingFirmado.set(s.Id);
    this.contractService.downloadContratoFirmado(s.Id).subscribe({
      next: blob => {
        this.downloadingFirmado.set(null);
        this.saveBlob(blob, `contrato_firmado_${s.Id}.pdf`);
      },
      error: () => {
        this.downloadingFirmado.set(null);
        this.showFeedback('error', 'Descarga no disponible',
          'No se pudo descargar el contrato firmado desde Energy Expert.');
      },
    });
  }

  direccionFiscal(s: ServicioListItem): string {
    const linea2 = [s.CPCliente, s.PoblacionCliente].filter(Boolean).join(' ');
    return [s.DireccionCliente, linea2, s.ProvinciaCliente].filter(Boolean).join(', ') || '—';
  }

  fmtEuros(v: number | null | undefined): string {
    return v ? v.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }) : '—';
  }

  renovar(s: ServicioListItem): void {
    // Abre el comparador con CUPS + consumo + tarifa actual prellenados.
    // El comparador leerá estos query params en su ngOnInit para inicializar el flujo.
    this.router.navigate(['/dashboard/comparator'], {
      queryParams: {
        cups:    s.CUPS,
        consumo: this.consumoServicio(s),
        tarifa:  s.Tarifa,
        origin:  'renewal',
      },
    });
    this.closeDrawer();
  }

  toggleFacturas(s: ServicioListItem): void {
    const current = this.expandedFacturas();
    const opening = current !== s.Id;
    this.expandedFacturas.set(opening ? s.Id : null);
    if (opening) {
      this.expandedIncidencias.set(null);
      this.loadFacturas(s);
      this.revealSection(`facturas-${s.Id}`);
    }
  }

  /**
   * Lleva la vista hasta la sección recién abierta (facturas / incidencias): se abre
   * debajo del pliegue y, sin desplazamiento, el usuario no nota que ha pasado algo.
   * Espera fotograma a fotograma a que Angular pinte la sección (@if), busca el
   * contenedor con scroll del drawer (PrimeNG lo monta fuera de este componente) y
   * desplaza restando la cabecera fija para que no la tape.
   */
  private revealSection(id: string, attempt = 0): void {
    if (typeof window === 'undefined') return;
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (!el) {
        if (attempt < 30) this.revealSection(id, attempt + 1);
        return;
      }
      const scroller = this.findScrollParent(el);
      if (!scroller) { el.scrollIntoView({ block: 'start' }); return; }
      const header = scroller.querySelector<HTMLElement>('header.sticky');
      const offset = (header?.offsetHeight ?? 0) + 12;
      const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - offset;
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      scroller.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
    });
  }

  private findScrollParent(el: HTMLElement): HTMLElement | null {
    let node = el.parentElement;
    while (node && node !== document.body) {
      const oy = getComputedStyle(node).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight) return node;
      node = node.parentElement;
    }
    return null;
  }


  loadFacturas(s: ServicioListItem): void {
    const cache = this.facturasCache();
    if (cache[s.Id] && cache[s.Id] !== 'error') return;
    this.facturasCache.set({ ...cache, [s.Id]: 'loading' });
    this.contractService.getFacturasByContrato(s.CUPS).subscribe({
      next: raw => {
        const items = this.normalizeFacturas(raw);
        this.facturasCache.set({ ...this.facturasCache(), [s.Id]: items });
        this.cdr.markForCheck();
        // Con la lista ya pintada hay recorrido para llevarla a la vista.
        if (this.expandedFacturas() === s.Id) this.revealSection(`facturas-${s.Id}`);
      },
      error: () => {
        this.facturasCache.set({ ...this.facturasCache(), [s.Id]: 'error' });
        this.cdr.markForCheck();
      },
    });
  }

  private normalizeFacturas(raw: unknown): InvoiceRow[] {
    // El backend devuelve JsonElement raw. Toleramos que sea array o {data:[]}.
    const arr = Array.isArray(raw)
      ? raw
      : (raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown[] }).data))
        ? (raw as { data: unknown[] }).data
        : [];
    return arr.map((f: Record<string, unknown>) => ({
      id:            typeof f['Id']          === 'number' ? (f['Id']          as number) : 0,
      numero:        typeof f['NumeroFactura'] === 'string' ? (f['NumeroFactura'] as string) : null,
      fechaEmision:  typeof f['FechaEmision'] === 'string' ? (f['FechaEmision'] as string) : null,
      fechaInicio:   typeof f['FechaInicio']  === 'string' ? (f['FechaInicio']  as string) : null,
      fechaFin:      typeof f['FechaFin']     === 'string' ? (f['FechaFin']     as string) : null,
      importe:       typeof f['Importe']      === 'number' ? (f['Importe']      as number) : null,
      consumoKwh:    typeof f['ConsumoKwh']   === 'number' ? (f['ConsumoKwh']   as number) : null,
      idArchivo:     typeof f['IdArchivo']    === 'number' ? (f['IdArchivo']    as number) : null,
    }));
  }

  downloadFactura(idArchivo: number): void {
    this.contractService.getContratoArchivo(idArchivo).subscribe({
      next: blob => this.saveBlob(blob, `factura_${idArchivo}.pdf`),
      error: () => this.showFeedback('error', 'Descarga no disponible',
        'No se pudo descargar la factura.'),
    });
  }

  toggleIncidencias(idContrato: number): void {
    const current = this.expandedIncidencias();
    const opening = current !== idContrato;
    this.expandedIncidencias.set(opening ? idContrato : null);
    if (opening) {
      this.expandedFacturas.set(null);
      const s = this.services().find(x => x.Id === idContrato);
      this.loadIncidencias(idContrato, s?.CUPS ?? '');
      this.revealSection(`incidencias-${idContrato}`);
    }
  }

  private loadIncidencias(idContrato: number, cups: string): void {
    const cache = this.incidenciasCache();
    if (Array.isArray(cache[idContrato])) return;
    if (!cups) {
      this.incidenciasCache.set({ ...cache, [idContrato]: [] });
      return;
    }
    this.incidenciasCache.set({ ...cache, [idContrato]: 'loading' });
    this.incidenceService.listByCups(cups).subscribe({
      next: items => {
        this.incidenciasCache.set({ ...this.incidenciasCache(), [idContrato]: items });
        this.cdr.markForCheck();
        if (this.expandedIncidencias() === idContrato) this.revealSection(`incidencias-${idContrato}`);
      },
      error: () => {
        this.incidenciasCache.set({ ...this.incidenciasCache(), [idContrato]: 'error' });
        this.cdr.markForCheck();
      },
    });
  }

  openIncidenceForm(idContrato: number): void {
    this.incidenceFormFor.set(idContrato);
    this.newIncidenceType.set('ErrorFacturacion');
    this.newIncidenceDescription.set('');
    this.faltaDocumentacion.set('');
  }

  cancelIncidenceForm(): void {
    this.incidenceFormFor.set(null);
  }

  submitIncidence(idContrato: number): void {
    if (this.isFaltaType()) {
      this.submitFalta(idContrato);
      return;
    }
    const description = this.newIncidenceDescription().trim();
    if (!description) {
      this.showFeedback('info', 'Faltan datos', 'Escribe un comentario para la incidencia.');
      return;
    }
    const s = this.services().find(x => x.Id === idContrato);
    const cups = s?.CUPS ?? '';
    const clienteNombre = this.client()?.NombreCliente ?? '';
    if (!cups || !clienteNombre) {
      this.showFeedback('error', 'Datos incompletos', 'Falta CUPS o nombre de cliente para crear la incidencia.');
      return;
    }
    this.submittingIncidence.set(true);
    this.incidenceService.create({
      cups,
      clienteNombre,
      clienteNif:  this.client()?.NIF ?? null,
      type:        this.newIncidenceType() as never,
      description,
    }).subscribe({
      next: created => {
        const cache = this.incidenciasCache();
        const existing = Array.isArray(cache[idContrato]) ? (cache[idContrato] as Incidence[]) : [];
        this.incidenciasCache.set({ ...cache, [idContrato]: [created, ...existing] });
        this.incidenceFormFor.set(null);
        this.submittingIncidence.set(false);
        this.cdr.markForCheck();
      },
      error: () => {
        this.submittingIncidence.set(false);
        this.showFeedback('error', 'Error', 'No se pudo crear la incidencia.');
      },
    });
  }

  private submitFalta(idContrato: number): void {
    const motivo = this.newIncidenceDescription().trim();
    const documentacion = this.faltaDocumentacion().trim();
    if (!motivo && !documentacion) {
      this.showFeedback('info', 'Faltan datos', 'Indica el motivo o el documento que falta.');
      return;
    }
    this.submittingIncidence.set(true);
    this.tramitacion.crear({
      idServicio: idContrato,
      tipo: this.newIncidenceType().slice('tram:'.length) as TramitacionTipo,
      motivo: motivo || undefined,
      documentacionNecesaria: documentacion || undefined,
    }).subscribe({
      next: () => {
        this.submittingIncidence.set(false);
        this.incidenceFormFor.set(null);
        this.showFeedback('info', 'Registrado', 'El colaborador lo verá en "Incidencias".');
      },
      error: () => {
        this.submittingIncidence.set(false);
        this.showFeedback('error', 'No se pudo registrar', 'Inténtalo de nuevo.');
      },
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
        // Buscamos la incidencia por id en todas las caches (contratoExtId ya no es key fiable).
        const cache = this.incidenciasCache();
        const nextCache: Record<number, Incidence[] | 'loading' | 'error'> = { ...cache };
        for (const key of Object.keys(nextCache)) {
          const id = Number(key);
          const list = nextCache[id];
          if (Array.isArray(list) && list.some(i => i.id === inc.id)) {
            nextCache[id] = list.map(i => i.id === updated.id ? updated : i);
          }
        }
        this.incidenciasCache.set(nextCache);
        this.submittingCloseIncidence.set(false);
        this.closeIncidenceTarget.set(null);
        this.closeIncidenceNote.set('');
        this.cdr.markForCheck();
      },
      error: () => {
        this.submittingCloseIncidence.set(false);
        this.showFeedback('error', 'Error', 'No se pudo cerrar la incidencia. Reintenta más tarde.');
      },
    });
  }

  private saveBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ── Edición del contrato antes de firma ─────────────────────────────────

  toggleEdit(s: ServicioListItem): void {
    const current = this.editingServicioId();
    if (current === s.Id) {
      this.editingServicioId.set(null);
      return;
    }
    this.editEmailFacturacion.set(s.EmailFacturacion ?? '');
    this.editIban.set(s.CodigoCuentaDomiciliacion ?? '');
    this.editingServicioId.set(s.Id);
  }

  cancelEdit(): void {
    this.editingServicioId.set(null);
    this.editEmailFacturacion.set('');
    this.editIban.set('');
  }

  submitEdit(s: ServicioListItem): void {
    const idCliente = s.IdCliente;
    if (!idCliente) {
      this.showFeedback('error', 'No se puede editar',
        'Falta el identificador del cliente. Vuelve a abrir el detalle e intenta de nuevo.');
      return;
    }
    const patch: Record<string, string | null> = {};
    const newEmail = this.editEmailFacturacion().trim();
    const newIban  = this.editIban().trim().replace(/\s+/g, '').toUpperCase();

    if (newEmail !== (s.EmailFacturacion ?? '').trim()) patch['EmailFacturacion'] = newEmail || null;
    if (newIban !== (s.CodigoCuentaDomiciliacion ?? '').trim().replace(/\s+/g, '').toUpperCase()) {
      patch['CodigoCuentaDomiciliacion'] = newIban || null;
    }

    if (Object.keys(patch).length === 0) {
      this.cancelEdit();
      return;
    }

    this.submittingEdit.set(true);
    this.contractService.patchCliente(String(idCliente), patch).subscribe({
      next: () => {
        this.services.update(list => list.map(x => x.Id === s.Id
          ? { ...x, EmailFacturacion: newEmail, CodigoCuentaDomiciliacion: newIban }
          : x));
        this.submittingEdit.set(false);
        this.editingServicioId.set(null);
        this.cdr.markForCheck();
      },
      error: () => {
        this.submittingEdit.set(false);
        this.showFeedback('error', 'No se pudo guardar',
          'No se pudieron guardar los cambios. Reintenta más tarde.');
      },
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

function toggleInSet(set: ReadonlySet<number>, id: number): ReadonlySet<number> {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}
