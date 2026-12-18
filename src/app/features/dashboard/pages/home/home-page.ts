import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked, WritableSignal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { AuthService } from '@apolo-energies/auth';
import { Observable } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import { getUserRoles } from '../../../../core/helpers/auth.utils';
import { OpportunityCountsStore } from '../../../../core/services/opportunity-counts.store';
import { ContractService } from '../../../../core/services/contract.service';
import { TramitacionItem, TramitacionService } from '../../../../core/services/tramitacion.service';
import { AutofacturaService } from '../../../../core/services/autofactura.service';
import { CollaboratorScopeService } from '../../../../core/services/collaborator-scope.service';
import { ContratoClienteRow, ContratosCards } from '../../../../core/models/contrato.model';
import { PorMesResponse } from '../../../../core/models/autofactura.model';
import { NavSectionsService } from '../../../../layout/nav-sections.service';
import { HOME_URL } from '../../../../layout/layout.helpers';
import { PanelVersionsComponent } from './panel-versions';
import { PanelNocheComponent } from './panel-noche';
import { TOOL_ICONS, ToolKey, toolColor } from '../../../../layout/nav-icons';

/** Tarjeta de acceso directo: una herramienta del portal. */
interface HomeTile {
  key: ToolKey;
  label: string;
  description: string;
  /** Trazos SVG (viewBox 24) del icono, los mismos que en el menú. */
  icon: SafeHtml;
  /** Color de la herramienta (variable CSS que cambia con el tema). */
  color: string;
  url: string;
  qp?: Record<string, string>;
  badge?: number;
}

/** Fila de "Requiere su acción": una incidencia o un contrato que espera la firma. */
interface ActionRow {
  id: string;
  kind: 'incidencia' | 'firma';
  title: string;
  detail: string;
  status: string;
  /** danger = le toca al colaborador; warning = espera firma; muted = en manos de Apolo. */
  tone: 'danger' | 'warning' | 'muted';
  when: string;
  qp: Record<string, string>;
}

/** Filas visibles en "Requiere su acción"; el resto, en "Ver todas". */
const MAX_ACTIONS = 3;

const rtf = new Intl.RelativeTimeFormat('es-ES', { numeric: 'auto' });

/** "hoy", "ayer", "hace 4 días", "hace 2 meses"; vacío si la fecha no es válida. */
function ago(iso: string | null | undefined): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const days = Math.round((t - Date.now()) / 86_400_000);
  if (days > -45) return rtf.format(Math.min(days, 0), 'day');
  return rtf.format(Math.round(days / 30), 'month');
}

/** Estado de un bloque del panel que carga de forma independiente. */
type BlockState = 'loading' | 'ok' | 'error' | 'hidden';
interface Block<T> { state: BlockState; data: T | null; }

/** Entrada del menú → tarjeta. El orden es el del menú; Autofacturas solo está en el menú. */
const TILE_BY_TITLE: Record<string, { key: ToolKey; description: string; url?: string }> = {
  'Mercado':       { key: 'mercado',       description: 'Gráficas y análisis' },
  'Resumen':       { key: 'resumen',       description: 'Su cartera de un vistazo' },
  'Contratos':     { key: 'contratos',     description: 'Tabla y detalle' },
  'Oportunidades': { key: 'oportunidades', description: 'Seguimiento y pérdidas', url: '/dashboard/analytics/opportunities' },
  'Consulta SIPS': { key: 'sips',          description: 'Datos de un punto de suministro' },
  'Soporte':       { key: 'soporte',       description: 'Vídeos, tickets y chatbot' },
};

const CONTRACTS_URL = '/dashboard/contratos/contratos';

/** Segmentos de "Cartera por estado", en el orden del ciclo de vida del contrato. */
const ESTADOS: { key: keyof ContratosCards; label: string; estado: string; color: string }[] = [
  // Un solo protagonista (el azul de la marca); ámbar para lo que espera una acción; las bajas, en neutro.
  { key: 'estudios',     label: 'En estudio',    estado: 'para_estudio',  color: 'color-mix(in srgb, var(--color-primary) 30%, var(--color-card))' },
  { key: 'paraFirma',    label: 'Para firma',    estado: 'para_firma',    color: 'color-mix(in srgb, var(--color-primary) 60%, var(--color-card))' },
  { key: 'paraTramitar', label: 'Para tramitar', estado: 'para_tramitar', color: 'var(--color-warning)' },
  { key: 'activos',      label: 'Activos',       estado: 'activo',        color: 'var(--color-primary)' },
  { key: 'bajas',        label: 'Bajas',         estado: 'baja',          color: 'color-mix(in srgb, var(--color-muted-foreground) 45%, var(--color-card))' },
];

// es-ES no separa los miles en números de 4 cifras (1638); 'always' da 1.638.
// (El tipo de TS aún no admite 'always', aunque los navegadores sí: Baseline desde 2023.)
const ALWAYS = { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions;
const nf  = new Intl.NumberFormat('es-ES', ALWAYS);
const eurf = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, ...ALWAYS });

function ym(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Inicio del portal: panel de control (indicadores de la cartera) y, debajo, los accesos
 * directos. Las tarjetas salen del menú lateral (mismas reglas de rol, tenant y marca);
 * cada indicador usa un endpoint existente, que el backend ya filtra por delegación,
 * y un bloque que falla no rompe el resto.
 */
@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [PanelNocheComponent, RouterLink, NgTemplateOutlet, PanelVersionsComponent],
  templateUrl: './home-page.html',
  styles: `
    /* Banda de bienvenida: azul de la marca en ambos temas (texto blanco ≥ 4,5:1). */
    .hero {
      background:
        radial-gradient(60% 140% at 100% 0%, rgba(18, 175, 240, 0.55), transparent 60%),
        linear-gradient(120deg, #052338 0%, #07507a 55%, #0a6fa3 100%);
      box-shadow: 0 14px 30px -20px rgba(7, 80, 122, 0.8);
    }
    .hero-mark { opacity: 0.09; }
    .hero-logo-chip { background: #fff; border-radius: 0.5rem; padding: 0.25rem 0.5rem; height: 2rem; }
    /* Línea de la banda: solo tipografía; la cifra manda y el subrayado aparece al pasar. */
    .hero-fact { display: inline-flex; align-items: baseline; gap: 0.375rem; color: inherit; text-underline-offset: 4px; text-decoration-color: rgba(255, 255, 255, 0.5); }
    .hero-fact:hover { color: #fff; text-decoration-line: underline; }
    .hero-fact:focus-visible { outline: 2px solid #fff; outline-offset: 3px; border-radius: 2px; }
    .hero-fact__num { font-size: 18px; font-weight: 600; color: #fff; font-variant-numeric: tabular-nums; }
    .hero-fact__dot { align-self: center; width: 7px; height: 7px; border-radius: 9999px; background: #ff6b6b; box-shadow: 0 0 0 3px rgba(255, 107, 107, 0.22); }
    /* Atajos de la banda: uno sólido (la acción principal) y uno translúcido. */
    .hero-btn {
      display: inline-flex; align-items: center; gap: 0.5rem; height: 2.25rem; padding-inline: 0.875rem;
      border-radius: 0.625rem; font-size: 13.5px; font-weight: 600; white-space: nowrap;
      transition: background-color 150ms ease-out, translate 150ms ease-out;
    }
    .hero-btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    .hero-btn:active { translate: 0 1px; }
    .hero-btn--solid { background: #fff; color: #07507a; }
    .hero-btn--solid:hover { background: rgba(255, 255, 255, 0.88); }
    .hero-btn--ghost { color: #fff; background: rgba(255, 255, 255, 0.1); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.28); }
    .hero-btn--ghost:hover { background: rgba(255, 255, 255, 0.18); }

    /* Entrada coreografiada: banda, cartera, indicadores y accesos, escalonados. */
    @media (prefers-reduced-motion: no-preference) {
      .enter { animation: home-rise 520ms cubic-bezier(0.16, 1, 0.3, 1) both; animation-delay: calc(var(--i, 0) * 55ms); }
      @keyframes home-rise { from { opacity: 0; translate: 0 10px; } }
    }

    /* Accesos directos: las 6 en una fila cuando caben; si no, 3 × 2 o 2 × 3. */
    .accesos { container-type: inline-size; }
    @container (min-width: 760px) {
      .accesos-grid { grid-template-columns: repeat(6, minmax(0, 1fr)); }
    }


    /* Requiere su acción: el color marca de quién es el siguiente paso (sin bordes de color). */
    .acciones { background: var(--color-card); }
    /* Insignia de oportunidades: neutra, para no chocar con el color del icono. */
    .opp-count { background: var(--color-foreground); color: var(--color-card); }
    .acciones-ok { color: var(--color-success); background: color-mix(in srgb, var(--color-success) 14%, transparent); }
    .accion { --tone: var(--color-muted-foreground); transition: background-color 150ms ease-out; }
    .accion[data-tone='danger']  { --tone: var(--color-danger); }
    .accion[data-tone='warning'] { --tone: var(--color-warning); }
    .accion:hover { background: var(--color-muted); }
    .accion-icon { color: var(--tone); background: color-mix(in srgb, var(--tone) 14%, transparent); }
    .accion-status { color: var(--tone); background: color-mix(in srgb, var(--tone) 12%, transparent); }
    .kpi { container-type: inline-size; }

    /* Indicador: tarjeta limpia; el color vive solo en el icono. */
    .kpi-link {
      background: var(--color-card);
      border-color: var(--color-border);
      transition: border-color 160ms ease-out, translate 160ms ease-out, box-shadow 160ms ease-out;
    }
    .kpi-link:hover {
      border-color: color-mix(in srgb, var(--tone) 45%, var(--color-border));
      box-shadow: 0 10px 24px -16px rgba(0, 0, 0, 0.35);
      translate: 0 -2px;
    }
    .kpi-chip { color: var(--tone); background: color-mix(in srgb, var(--tone) 14%, transparent); }
    .kpi-value { font-size: 30px; }

    .cartera { background: var(--color-card); }
    .donut-arc { transition: stroke-dasharray 700ms cubic-bezier(0.16, 1, 0.3, 1); }
    @starting-style { .donut-arc { stroke-dasharray: 0 999; } }

    /* Accesos directos: tarjeta limpia con el icono en el color de su herramienta (el mismo del menú). */
    /* Accesos directos: tarjeta limpia; el color de la herramienta vive solo en el icono. */
    .home-tile {
      background: var(--color-card);
      transition: border-color 160ms ease-out, translate 160ms ease-out, box-shadow 160ms ease-out;
    }
    .home-tile:hover, .home-tile:focus-visible {
      border-color: color-mix(in srgb, var(--tc) 45%, var(--color-border));
      box-shadow: 0 10px 24px -16px rgba(0, 0, 0, 0.35);
      translate: 0 -2px;
    }
    .home-tile:focus-visible { outline: 2px solid var(--tc); outline-offset: 2px; }
    .home-tile__icon {
      color: var(--tc);
      background: color-mix(in srgb, var(--tc) 13%, transparent);
      transition: scale 200ms cubic-bezier(0.16, 1, 0.3, 1), rotate 200ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .home-tile::before {
      content: ''; position: absolute; inset: 0; opacity: 0; pointer-events: none;
      background: radial-gradient(180px circle at var(--mx, 50%) var(--my, 0%), color-mix(in srgb, var(--tc) 16%, transparent), transparent 70%);
      transition: opacity 200ms ease-out;
    }
    .home-tile:hover::before { opacity: 1; }
    .home-tile:hover .home-tile__icon { scale: 1.08; rotate: -4deg; }
    .home-tile__go { opacity: 0; translate: -3px 3px; transition: opacity 160ms ease-out, translate 160ms ease-out; }
    .home-tile:hover .home-tile__go, .home-tile:focus-visible .home-tile__go { opacity: 1; translate: 0 0; color: var(--tc); }

    @media (prefers-reduced-motion: reduce) {
      .kpi-link:hover, .home-tile:hover, .home-tile:focus-visible { translate: none; }
      .donut-arc { transition: none; }
      .home-tile:hover .home-tile__icon { scale: none; rotate: none; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage {
  private readonly nav = inject(NavSectionsService);
  private readonly auth = inject(AuthService);
  private readonly counts = inject(OpportunityCountsStore);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly contracts = inject(ContractService);
  private readonly tramitacion = inject(TramitacionService);
  private readonly autofacturas = inject(AutofacturaService);
  /** "Ver como colaborador" del Master: los contratos siguen la selección, igual que en Resumen. */
  readonly scope = inject(CollaboratorScopeService);
  /** Versiones del Panel que Javi mantiene (15-12-2026): 1 Resumen y 3 Analítica. */
  /** Panel definitivo elegido por Javi (las demás versiones quedan en el historial de la rama). */
  readonly pv = signal<string>('final');
  readonly hdl = [{ id: '1', l: 'Actual' }, { id: '2', l: 'Sin título' }, { id: '3', l: 'Migas' }, { id: '4', l: 'Saludo' }, { id: '5', l: 'Tira con cifras' }];
  readonly actl = [{ id: '1', l: 'Azul relleno' }, { id: '2', l: 'Azul suave' }, { id: '3', l: 'Raya azul' }, { id: '4', l: 'Gris y punto' }];
  private lsGet(k: string, d: string): string { try { return localStorage.getItem(k) ?? d; } catch { return d; } }
  readonly fulll = [{ id: '0', l: 'Actual' }, { id: '1', l: 'Mosaico' }, { id: '2', l: 'Informe' }, { id: '3', l: 'Mesa de trabajo' }];
  readonly fulls = signal(this.lsGet('apolo-panel-full', '0'));
  readonly hds = signal(this.lsGet('apolo-panel-hd', '1'));
  readonly acts = signal(this.lsGet('apolo-menu-act', '1'));
  pick(sg: WritableSignal<string>, key: string, v: string): void { sg.set(v); try { localStorage.setItem(key, v); } catch { /* sin almacenamiento */ } }
  readonly kss = [{ id: '11', l: 'Actual' }, { id: '13', l: 'Analítica' }, { id: '14', l: 'Cifra grande' }, { id: '15', l: 'Cuatro tarjetas' }, { id: '16', l: 'Lista y barras' }];
  readonly ks = signal(typeof localStorage !== 'undefined' ? (localStorage.getItem('apolo-panel-k') ?? '11') : '11');
  setKs(v: string): void { this.ks.set(v); try { localStorage.setItem('apolo-panel-k', v); } catch { /* sin almacenamiento */ } }
  readonly pss = [{ id: '1', l: 'Tres tarjetas' }, { id: '2', l: 'Una tarjeta' }, { id: '3', l: 'Altas por día' }, { id: '4', l: 'Semicírculos' }];
  readonly ps = signal<string>((() => { try { const v = localStorage.getItem('apolo-panel-g3'); return v && ['1', '2', '3', '4'].includes(v) ? v : '1'; } catch { return '1'; } })());
  setPs(id: string): void { this.ps.set(id); try { localStorage.setItem('apolo-panel-g3', id); } catch { /* sin almacenamiento */ } }

  readonly contractsUrl = CONTRACTS_URL;
  readonly estados = ESTADOS;

  // Constantes propias (no vienen del usuario): se marcan como confiables para que
  // el saneador de Angular no elimine los <path> del SVG.
  private readonly icons = Object.fromEntries(
    Object.entries(TOOL_ICONS).map(([k, v]) => [k, this.sanitizer.bypassSecurityTrustHtml(v.content)]),
  ) as Record<ToolKey, SafeHtml>;


  /** Logo sobre la banda azul: la versión blanca del tenant; un logo de marca blanca va sobre una pastilla clara. */
  readonly heroLogo = computed(() => {
    const src = this.nav.logoSrc();
    if (!src) return null;
    const tenant = src === environment.logoUrl || src === environment.logoOnLightUrl;
    return tenant ? { src: environment.logoUrl, chip: false } : { src, chip: true };
  });

  /** Isotipo de fondo de la banda (solo Apolo). */
  readonly heroMark = environment.features.userDetail ? '/apolo/isotipo_blanco.svg' : null;

  private readonly toolTitles = computed(() => new Set(this.nav.tools().map(t => t.item.title)));
  readonly hasContracts    = computed(() => this.toolTitles().has('Contratos'));
  readonly hasAutofacturas = computed(() => this.toolTitles().has('Autofacturas'));
  readonly altaUrl = computed(() => this.nav.tools().find(t => t.item.title === 'Alta rápida')?.url ?? null);
  readonly comparadorUrl = computed(() => this.nav.tools().find(t => t.item.title === 'Comparador')?.url ?? null);

  /** Nombre de pila para el saludo; sin nombre, el título es "Panel de control". */
  readonly firstName = computed(() => {
    const u = this.auth.currentUser();
    const raw = (typeof u?.name === 'string' && u.name.trim()) || '';
    return raw.split(/\s+/)[0] || null;
  });

  readonly today = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  private readonly pending = computed(() => {
    const b = this.counts.badges();
    if (!b) return 0;
    const roles = getUserRoles(this.auth.currentUser());
    const isColaborador = (roles.includes('Colaborador') || roles.includes('Colaborador - Referenciador')) && !roles.includes('Master');
    return (b.electricity ?? 0) + (isColaborador ? 0 : (b.gas ?? 0));
  });

  readonly tiles = computed<HomeTile[]>(() => {
    const tiles: HomeTile[] = [];
    for (const t of this.nav.tools()) {
      const cfg = TILE_BY_TITLE[t.item.title];
      if (t.url === HOME_URL || !cfg) continue;
      tiles.push(this.tile(cfg.key, t.item.title, cfg.description, cfg.url ?? t.url,
        cfg.key === 'oportunidades' ? this.pending() : undefined));
    }
    return tiles;
  });

  private tile(key: ToolKey, label: string, description: string, url: string, badge?: number, qp?: Record<string, string>): HomeTile {
    return { key, label, description, icon: this.icons[key], color: toolColor(key), url, qp, badge };
  }

  // ── Panel de control ─────────────────────────────────────────────────────────
  readonly cards       = signal<Block<ContratosCards>>({ state: 'loading', data: null });
  readonly incidencias = signal<Block<TramitacionItem[]>>({ state: 'loading', data: null });
  /** Primeros contratos para firma (los más antiguos), para "Requiere su acción". */
  readonly firma       = signal<Block<ContratoClienteRow[]>>({ state: 'loading', data: null });

  /** Lo que espera una acción: primero las incidencias que le tocan al colaborador, luego las firmas. */
  readonly acciones = computed<ActionRow[]>(() => {
    const inc = (this.incidencias().data ?? [])
      .map(i => {
        const suya = !i.registro || i.registro.resultado == null;
        const motivo = i.registro?.motivo || i.registro?.documentacionNecesaria || i.informacionComplementaria || 'Incidencia en la tramitación';
        const fecha = i.registro?.desde ?? i.fechaEstado;
        return {
          sort: (suya ? 0 : 1),
          fecha: fecha ? Date.parse(fecha) || 0 : 0,
          row: {
            id: `i-${i.registro?.id ?? i.idServicio ?? i.idContratoQuixotic ?? i.cups}`,
            kind: 'incidencia', title: i.clienteNombre || i.cups || 'Contrato sin nombre',
            detail: motivo, status: suya ? 'Le toca a usted' : 'En revisión',
            tone: suya ? 'danger' : 'muted', when: ago(fecha), qp: { tramitacion: '1' },
          } satisfies ActionRow,
        };
      })
      .sort((a, b) => a.sort - b.sort || a.fecha - b.fecha)
      .map(x => x.row);
    const fir = (this.firma().data ?? []).map(c => {
      const caducada = c.EstadoFirma === 'expirado' || c.EstadoFirma === 'cancelado';
      const enviada = c.EstadoFirma === 'pendiente';
      return {
        id: `f-${c.RowKey ?? c.IdCliente}`,
        kind: 'firma', title: c.NombreComercialCliente || c.NombreCliente,
        detail: caducada ? 'La firma ha caducado: vuelva a enviarla' : enviada ? 'Enviado a firma, falta que el cliente firme' : 'Listo para enviar a firma',
        status: caducada ? 'Firma caducada' : enviada ? 'Esperando firma' : 'Sin enviar',
        tone: caducada ? 'danger' : 'warning',
        when: ago(c.UltimoMovimiento ?? c.FechaCreacion), qp: { estado: 'para_firma' },
      } satisfies ActionRow;
    });
    // Sitio para las dos clases cuando hay de ambas.
    const nInc = fir.length ? Math.min(inc.length, MAX_ACTIONS - 1) : inc.length;
    return [...inc.slice(0, nInc), ...fir].slice(0, MAX_ACTIONS);
  });

  /** Estado combinado del bloque de acciones. */
  readonly accionesState = computed<BlockState>(() => {
    const a = this.incidencias().state, b = this.firma().state;
    if (a === 'hidden' && b === 'hidden') return 'hidden';
    if (a === 'loading' || b === 'loading') return 'loading';
    if (a === 'error' && b === 'error') return 'error';
    return 'ok';
  });

  /** Totales para el pie del bloque. */
  readonly totalIncidencias = computed(() => this.incidencias().data?.length ?? 0);
  readonly totalFirma = computed(() => this.cards().data?.paraFirma ?? this.firma().data?.length ?? 0);
  readonly accionesParcial = computed(() => this.incidencias().state === 'error' || this.firma().state === 'error');
  readonly facturas    = signal<Block<PorMesResponse>>({ state: 'loading', data: null });

  /** Mes de las autofacturas mostradas, en texto ("noviembre de 2026"). */
  readonly facturasMes = computed(() => {
    const mes = this.facturas().data?.mes;
    if (!mes) return '';
    const [y, m] = mes.split('-').map(Number);
    return new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1));
  });

  /** Reparto de la cartera por estado: segmentos con valor > 0 y porcentajes que suman 100. */
  readonly cartera = computed(() => {
    const d = this.cards().data;
    if (!d) return { total: 0, segs: [] as { key: string; label: string; estado: string; color: string; value: number; pct: number }[] };
    const rows = ESTADOS
      .map(e => ({ ...e, value: (d[e.key] as number | null) ?? 0 }))
      .filter(e => e.key !== 'estudios' || d.estudios != null);
    const total = rows.reduce((a, r) => a + r.value, 0);
    if (!total) return { total: 0, segs: rows.map(r => ({ ...r, pct: 0 })) };
    // Porcentajes por mayor resto: siempre suman 100.
    const raw = rows.map(r => (r.value / total) * 100);
    const pcts = raw.map(Math.floor);
    raw.map((v, i) => ({ i, rest: v - pcts[i] })).sort((a, b) => b.rest - a.rest)
      .slice(0, 100 - pcts.reduce((a, v) => a + v, 0)).forEach(({ i }) => pcts[i]++);
    return { total, segs: rows.map((r, i) => ({ ...r, pct: pcts[i] })) };
  });

  /** Arcos del anillo de cartera (circunferencia de r=80), con un hueco de 2 entre arcos. */
  readonly donutC = 2 * Math.PI * 80;
  readonly donut = computed(() => {
    const { total, segs } = this.cartera();
    if (!total) return [];
    const C = this.donutC;
    const live = segs.filter(s => s.value > 0);
    const gap = live.length > 1 ? 2 : 0;
    let acc = 0;
    return live.map(s => {
      const full = (s.value / total) * C;
      const arc = { key: s.key, label: s.label, color: s.color, value: s.value, pct: s.pct, offset: acc, len: Math.max(full - gap, 1.5) };
      acc += full;
      return arc;
    });
  });

  /** Foco de luz que sigue al puntero en las tarjetas de acceso. */
  spotlight(e: PointerEvent): void {
    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
  }

  /** Pie de "Contratos activos": qué parte de la cartera son (sin bajas, que ya no cuentan). */
  readonly activosFoot = computed(() => {
    const d = this.cards().data;
    if (!d) return '';
    const vivos = (d.estudios ?? 0) + d.paraFirma + d.paraTramitar + d.activos;
    if (!vivos) return 'En vigor ahora mismo';
    return `${Math.round((d.activos / vivos) * 100)} % de su cartera viva`;
  });

  /** Leyenda: solo los estados con contratos; "<1" cuando el porcentaje redondea a 0. */
  readonly leyenda = computed(() => this.cartera().segs
    .filter(s => s.value > 0)
    .map(s => ({ ...s, pctLabel: s.pct === 0 ? '<1' : String(s.pct) })));

  /** Cifras de la frase de la banda (null = aún no han llegado o sin permiso). */
  readonly hoy = computed(() => {
    const c = this.cards(), inc = this.incidencias();
    const firma = c.state === 'ok' && c.data ? c.data.paraFirma : null;
    const n = inc.state === 'ok' && inc.data ? inc.data.length : null;
    return firma == null && n == null ? null : { firma, inc: n };
  });

  readonly carteraLabel = computed(() => {
    const c = this.cartera();
    return `Cartera por estado: ${c.segs.map(s => `${s.label} ${this.fmt(s.value)} (${s.pct === 0 && s.value ? '<1' : s.pct} %)`).join(', ')}.`;
  });

  constructor() {
    if (environment.features.opportunities) this.counts.ensureLoaded();

    // Cada bloque se carga cuando el menú confirma que el usuario tiene esa herramienta.
    let contractsLoaded = false;
    let facturasLoaded = false;
    effect(() => {
      const contracts = this.hasContracts();
      const facturas = this.hasAutofacturas();
      untracked(() => {
        if (contracts && !contractsLoaded) { contractsLoaded = true; this.loadCards(); this.loadIncidencias(); this.loadFirma(); }
        if (!contracts) { this.cards.set({ state: 'hidden', data: null }); this.incidencias.set({ state: 'hidden', data: null }); this.firma.set({ state: 'hidden', data: null }); }
        if (facturas && !facturasLoaded) { facturasLoaded = true; this.loadFacturas(); }
        if (!facturas) this.facturas.set({ state: 'hidden', data: null });
      });
    });

    // Todo el panel sigue al colaborador elegido (solo Master): recarga cada bloque.
    let first = true;
    effect(() => {
      this.scope.selected();
      if (first) { first = false; return; }
      untracked(() => {
        if (this.hasContracts()) { this.loadCards(); this.loadIncidencias(); this.loadFirma(); }
        if (this.hasAutofacturas()) this.loadFacturas();
      });
    });
  }

  loadCards(): void {
    this.load(this.cards, this.contracts.getContratosCards(null, this.scope.selected()?.id));
  }

  loadIncidencias(): void {
    this.load(this.incidencias, this.tramitacion.getIncidencias(undefined, this.scope.selected()?.id));
  }

  loadFirma(): void {
    this.load(this.firma, this.contracts.getContratos({
      estado: 'para_firma', orderBy: 'FechaCreacion', limit: MAX_ACTIONS,
      targetUserId: this.scope.selected()?.id,
    }), r => r.data ?? []);
  }

  retryAcciones(): void {
    if (this.incidencias().state === 'error') this.loadIncidencias();
    if (this.firma().state === 'error') this.loadFirma();
  }

  retryBlock(block: 'cards' | 'incidencias' | 'facturas'): void {
    if (block === 'cards') this.loadCards();
    else if (block === 'incidencias') this.loadIncidencias();
    else this.loadFacturas();
  }

  /**
   * Autofacturas del último mes cerrado: el mes en curso aún se está liquidando (lleva
   * rectificativas sin compensar y puede salir en negativo). Si el mes cerrado no tiene
   * ninguna, se usa el anterior a ese.
   */
  loadFacturas(): void {
    const now = new Date();
    const closed = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const before = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    const target = this.scope.selected()?.id;
    this.facturas.set({ state: 'loading', data: null });
    this.autofacturas.getPorMes(ym(closed), target).subscribe({
      next: r => {
        if (r.autofacturas?.length) { this.facturas.set({ state: 'ok', data: r }); return; }
        this.load(this.facturas, this.autofacturas.getPorMes(ym(before), target));
      },
      error: (e: { status?: number }) => this.facturas.set({ state: e?.status === 403 ? 'hidden' : 'error', data: null }),
    });
  }

  /** 403 = el rol no tiene ese dato: el bloque se oculta en vez de mostrar un error. */
  private load<R, T>(target: WritableSignal<Block<T>>, src: Observable<R>, map: (r: R) => T = r => r as unknown as T): void {
    target.set({ state: 'loading', data: null });
    src.subscribe({
      next: r => target.set({ state: 'ok', data: map(r) }),
      error: (e: { status?: number }) => target.set({ state: e?.status === 403 ? 'hidden' : 'error', data: null }),
    });
  }

  fmt(n: number | null | undefined): string {
    return n == null ? '—' : nf.format(n);
  }

  eur(n: number | null | undefined): string {
    return n == null ? '—' : eurf.format(n);
  }
}
