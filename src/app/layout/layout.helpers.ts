import { SidebarChildItem, SidebarSection } from '@apolo-energies/sidebar';
import { TOOL_ICONS, ToolKey } from './nav-icons';
import { environment } from '../../environments/environment';
import { ROLE_PERMISSIONS } from './layout.constants';

/**
 * Resolves the sidebar `accessFn`: whether the current user's roles grant
 * any of the given permission keys. Extracted from Layout to keep it under
 * the file-size guideline (R1) — same rules, no behavior change.
 */
export function hasAccess(access: string[] | undefined, roles: string[]): boolean {
  if (!access || access.length === 0) return true;
  if (roles.includes('Master')) return true;
  const granted = roles.flatMap(r => ROLE_PERMISSIONS[r] ?? []);
  const isComercial = roles.includes('Comercial');
  const effective = isComercial ? [...granted, 'sips:view', 'markets:view'] : granted;
  return access.some(key => effective.includes(key));
}

export interface BuildSidebarSectionsParams {
  /** Roles of the current user (see getUserRoles). */
  roles: string[];
  /** environment.features.userDetail — true only for the Apolo tenant. */
  isApolo: boolean;
  userId: string | null;
  isSubUser: boolean;
  /** Módulos de la marca blanca del usuario (BrandModulesService.brandAllows); true si no hay marca. */
  brandAllows: (code: string) => boolean;
  /** true solo para el admin de la marca blanca (BrandModulesService.isBrandOwner). */
  isBrandOwner: boolean;
  /** true si el usuario pertenece a una marca blanca (BrandModulesService.brandId). */
  hasBrand: boolean;
  /** true si el colaborador (sin marca) tiene su propia API key activa. */
  hasApiCredential: boolean;
  /** Alta rápida disponible (BrandModulesService.isEnabled('quickAction')). */
  hasQuickAction: boolean;
}

/** Ruta del Inicio (panel de control). */
export const HOME_URL = '/dashboard/inicio';

/**
 * Menú lateral reducido: Panel de control + las 8 herramientas del Inicio + Autofacturas.
 * Cada entrada conserva las mismas reglas de tenant, rol y marca blanca que tenía en el
 * menú anterior (ver buildSidebarSectionsLegacy, comentado al final del archivo).
 * Facturación, Colaborador, Analítica, Mis clientes y Consultas SIPS ya no tienen entrada
 * propia; sus rutas siguen existiendo. Los ajustes de administración viven dentro de "Cuenta".
 */
export function buildSidebarSections(params: BuildSidebarSectionsParams): SidebarSection[] {
  const { roles, isApolo, userId, isSubUser, brandAllows, isBrandOwner, hasBrand, hasApiCredential, hasQuickAction } = params;
  const isColaborador = (roles.includes('Colaborador') || roles.includes('Colaborador - Referenciador')) && !roles.includes('Master');
  const hasContracts = isApolo && environment.features.contracts && brandAllows('contracts');
  // Mismo icono y color que la tarjeta del Inicio (ver nav-icons.ts y .tool-ic en styles.css).
  const icon = (k: ToolKey) => ({ type: 'apolo' as const, icon: TOOL_ICONS[k], size: 20, strokeWidth: 1.6, className: `tool-ic tool-ic--${k}` });

  const ajustesChildren: SidebarChildItem[] = isColaborador && isApolo
    ? [
        ...(!isBrandOwner && brandAllows('userDetail') ? [
          { title: 'Comerciales', url: '/dashboard/settings/my-comercials',       access: ['settings.colaborador:view'] },
        ] : []),
        ...(!isBrandOwner && brandAllows('commissions') ? [
          { title: 'Comisiones',  url: '/dashboard/settings/sub-user-commissions', access: ['settings.colaborador:view'] },
        ] : []),
        ...(isBrandOwner ? [
          { title: 'Mis colaboradores', url: '/dashboard/settings/my-collaborators', access: ['settings.colaborador:view'] },
        ] : []),
        ...((isBrandOwner && brandAllows('apiIntegration')) || (!hasBrand && hasApiCredential) ? [
          { title: 'Integración API', url: '/dashboard/settings/api-integration', access: ['settings.colaborador:view'] },
        ] : []),
      ]
    : [
        { title: 'Usuarios',   url: '/dashboard/settings/users',      access: ['settings.users:view'] },
        { title: 'Comisión',   url: '/dashboard/settings/commission', access: ['settings.commission:view'] },
        // La plantilla del contrato de colaborador está en "Altas colaboradores" > Editar contrato.
        { title: 'Tarifas',    url: '/dashboard/tariffs',             access: ['support:view'] },
        ...(isApolo && !isColaborador ? [
          { title: 'Landings', url: '/dashboard/landings', access: ['analytics:view'] },
          { title: 'Leads web', url: '/dashboard/leads-web', access: ['analytics:view'] },
          { title: 'Marcas Blancas', url: '/dashboard/brands', access: ['analytics:view'] },
        ] : []),
      ];

  // "Cuenta" agrupa el perfil y los ajustes: así ningún ajuste de administración se queda sin acceso.
  const cuentaChildren: SidebarChildItem[] = [
    ...(isApolo && userId && !isSubUser ? [{ title: 'Mi perfil', url: `/dashboard/settings/users/${userId}` }] : []),
    ...ajustesChildren.map(c => ({ ...c, access: c.access ?? ['settings:view'] })),
  ];

  // Comparador y Consulta SIPS son herramientas separadas, cada una con su paso previo Luz / Gas
  // (el gas solo existe en Apolo: en el resto se va directo a luz).
  const comparadorUrl = environment.features.userDetail ? '/dashboard/comparador' : '/dashboard/comparator';
  const sipsUrl = environment.features.userDetail ? '/dashboard/consulta-sips' : '/dashboard/sips';

  return [
    {
      section: 'GENERAL',
      items: [
        { title: 'Panel de control', icon: icon('inicio'), url: HOME_URL },
        ...(isApolo && !isColaborador && environment.features.markets && brandAllows('markets') ? [
          { title: 'Mercado', icon: icon('mercado'), url: '/dashboard/markets', access: ['markets:view'] },
        ] : []),
        ...(hasContracts ? [
          { title: 'Resumen',   icon: icon('resumen'),  url: '/dashboard/resumen',             access: ['contratos:view'] },
          { title: 'Contratos', icon: icon('contratos'), url: '/dashboard/contratos/contratos', access: ['contratos:view'] },
        ] : []),
        ...(isApolo ? [
          { title: 'Autofacturas', icon: icon('autofacturas'), url: '/dashboard/autofacturas', access: ['autofacturas:view'] },
        ] : []),
        // Alta de colaboradores (Master, solo Apolo): invitar, revisar la documentación y aprobar,
        // ver los contratos firmados/pendientes y editar la plantilla del contrato.
        ...(isApolo && !isColaborador && environment.features.contracts ? [{
          title: 'Altas colaboradores',
          icon: icon('colaboradores'),
          access: ['templates:view'],
          children: [
            { title: 'Contratos colaboradores', url: '/dashboard/collaborator-contracts', access: ['templates:view'] },
            { title: 'Revisión de altas',       url: '/dashboard/collaborator-reviews',   access: ['templates:view'] },
            { title: 'Editar contrato',         url: '/dashboard/templates',              access: ['templates:view'] },
          ],
        }] : []),
        ...(environment.features.opportunities && brandAllows('opportunities') ? [{
          title: 'Oportunidades',
          icon: icon('oportunidades'),
          access: ['opportunities:view'],
          children: [
            { title: 'Luz', url: '/dashboard/analytics/opportunities/luz', access: ['opportunities:view'] },
            ...(isColaborador ? [] : [
              { title: 'Gas', url: '/dashboard/analytics/opportunities/gas', access: ['opportunities:view'] },
            ]),
          ],
        }] : []),
        ...(brandAllows('comparator') ? [
          { title: 'Comparador', icon: icon('comparador'), url: comparadorUrl, access: ['comparator:view'] },
        ] : []),
        ...(brandAllows('sips') ? [
          { title: 'Consulta SIPS', icon: icon('sips'), url: sipsUrl, access: ['sips:view'] },
        ] : []),
        ...(hasQuickAction ? [
          { title: 'Alta rápida', icon: icon('alta'), url: '/dashboard/fast-discharge/select-type' },
        ] : []),
      ],
    },
    {
      section: 'SOPORTE',
      items: [
        ...((isColaborador && !isApolo) || !brandAllows('support') ? [] : [
          { title: 'Soporte', icon: icon('soporte'), url: '/dashboard/support', access: ['support:view'] },
        ]),
        ...(cuentaChildren.length ? [{ title: 'Cuenta', icon: icon('cuenta'), children: cuentaChildren }] : []),
      ],
    },
  ].filter(s => s.items.length > 0);
}

/* ─────────────────────────────────────────────────────────────────────────────
 * MENÚ ANTERIOR — desactivado, se conserva comentado (no borrar).
 * Para volver a él: descomentar, exportarlo, reponer sus iconos en el import
 * de '@apolo-energies/icons' (ArrowDownBoxIcon, CompassIcon, NoteIcon, PieIcon, SettingsIcon,
 * StarIcon, SupportIcon, UserCircleIcon, UserIcon) y usarlo en NavSectionsService.sections.
 * ─────────────────────────────────────────────────────────────────────────────

// Builds the sidebar sections/items for Layout, gated by tenant
// (Apolo vs. Coexpal/Renova) and role (Colaborador vs. the rest).
function buildSidebarSectionsLegacy(params: BuildSidebarSectionsParams): SidebarSection[] {
  const { roles, isApolo, userId, isSubUser, brandAllows, isBrandOwner, hasBrand, hasApiCredential } = params;
  const isColaborador = (roles.includes('Colaborador') || roles.includes('Colaborador - Referenciador')) && !roles.includes('Master');

  const ajustesChildren: SidebarChildItem[] = isColaborador && isApolo
    ? [
        // El admin de marca blanca solo gestiona "Mis colaboradores" — Comerciales/Comisiones
        // son del colaborador individual, no del dueño de la marca.
        ...(!isBrandOwner && brandAllows('userDetail') ? [
          { title: 'Comerciales', url: '/dashboard/settings/my-comercials',       access: ['settings.colaborador:view'] },
        ] : []),
        ...(!isBrandOwner && brandAllows('commissions') ? [
          { title: 'Comisiones',  url: '/dashboard/settings/sub-user-commissions', access: ['settings.colaborador:view'] },
        ] : []),
        ...(isBrandOwner ? [
          { title: 'Mis colaboradores', url: '/dashboard/settings/my-collaborators', access: ['settings.colaborador:view'] },
        ] : []),
        // Solo si Master le activó el módulo a esta marca (lo hace cuando le crea una API key) —
        // sin eso, no tiene nada que ver en esa página. Un colaborador sin marca entra por la
        // otra condición: Master le generó su propia key directo (ver CreateUserApiCredentialUseCase),
        // sin concepto de "módulo" de por medio.
        ...((isBrandOwner && brandAllows('apiIntegration')) || (!hasBrand && hasApiCredential) ? [
          { title: 'Integración API', url: '/dashboard/settings/api-integration', access: ['settings.colaborador:view'] },
        ] : []),
      ]
    : [
        { title: 'Usuarios',   url: '/dashboard/settings/users',      access: ['settings.users:view'] },
        { title: 'Comisión',   url: '/dashboard/settings/commission', access: ['settings.commission:view'] },
        // Plantillas (contrato de colaborador) y Contratos colaboradores se movieron a
        // APOLO ENERGIES > Altas colaboradores.
        // Tarifas unifica Luz/Gas: entra siempre por Luz (/dashboard/tariffs) y desde ahí
        // se navega a Gas (Tramos/Parámetros/Productos) con el toggle propio de la página —
        // ver EnergyRouteToggleComponent/GasTariffsNavComponent. Antes eran 3 ítems de sidebar
        // sueltos ("Gas · Tramos/Parámetros/Productos"); las rutas siguen existiendo igual,
        // solo se quitaron del sidebar.
        { title: 'Tarifas',    url: '/dashboard/tariffs',             access: ['support:view'] },
        // Landings es exclusivo de Apolo (Coexpal/Renovae solo usan Luz) y Master-only dentro
        // de Apolo; comparte analytics:view con Analítica pero no debe aparecerle al Colaborador
        // (defensa en profundidad para el edge case Colaborador en whitelabel no-Apolo, donde el
        // ternario externo no lo excluye).
        ...(isApolo && !isColaborador ? [
          { title: 'Landings', url: '/dashboard/landings', access: ['analytics:view'] },
          { title: 'Leads web', url: '/dashboard/leads-web', access: ['analytics:view'] },
          { title: 'Marcas Blancas', url: '/dashboard/brands', access: ['analytics:view'] },
        ] : []),
      ];

  const analiticaChildren: SidebarChildItem[] = [
    ...(brandAllows('history')    ? [{ title: 'Historial',    url: '/dashboard/analytics/history',    access: ['analytics.history:view'] }] : []),
    ...(brandAllows('statistics') ? [{ title: 'Estadísticas', url: '/dashboard/analytics/statistics', access: ['analytics.statistics:view'] }] : []),
    ...(brandAllows('reports')    ? [{ title: 'Reportes',     url: '/dashboard/analytics/reports',    access: ['analytics.statistics:view'] }] : []),
  ];

  const sections: SidebarSection[] = [
    // APOLO ENERGIES > Facturación es Master-only (comparte analytics:view con Analítica).
    ...(isApolo && !isColaborador ? [{
      section: 'APOLO ENERGIES',
      items: [
        {
          title: 'Facturación',
          icon: { type: 'apolo' as const, icon: NoteIcon, size: 20 },
          url: '/dashboard/energies/invoices',
          access: ['analytics:view'],
        },
         ...(environment.features.markets && brandAllows('markets') ? [{
          title: 'Mercados',
          icon: { type: 'apolo' as const, icon: PieIcon, size: 20 },
          url: '/dashboard/markets',
          access: ['markets:view'],
        }] : []),
        // Alta de colaboradores: revisar la documentación y aprobar altas, invitar, ver contratos firmados/pendientes y editar la plantilla
        // del contrato (feature exclusiva de Apolo — Coexpal/Renovae no la usan).
        ...(environment.features.contracts ? [{
          title: 'Altas colaboradores',
          icon: { type: 'apolo' as const, icon: NoteIcon, size: 20 },
          access: ['templates:view'],
          children: [
            { title: 'Revisión de altas',        url: '/dashboard/collaborator-reviews',   access: ['templates:view'] },
            { title: 'Contratos colaboradores',  url: '/dashboard/collaborator-contracts', access: ['templates:view'] },
            { title: 'Editar contrato',          url: '/dashboard/templates',              access: ['templates:view'] },
          ],
        }] : []),
        // Abre el modal "ver como colaborador" (Historial/Estadística) — no navega,
        // ver openCollaboratorDialogGuard.
        {
          title: 'Colaborador',
          icon: { type: 'apolo' as const, icon: UserCircleIcon, size: 20 },
          url: '/dashboard/collaborator-scope',
          access: ['analytics:view'],
        },
      ],
    }] : []),
    {
      section: 'GENERAL',
      items: [
        ...(analiticaChildren.length > 0 ? [{
          title: 'Analítica',
          icon: { type: 'apolo' as const, icon: PieIcon, size: 20 },
          access: ['analytics:view'],
          // Historial/Estadísticas/Reportes unifican Luz/Gas: el link del sidebar entra
          // siempre por Luz, y desde la página se navega a Gas con EnergyRouteToggleComponent
          // (mismo patrón que Tarifas). Antes eran 6 ítems (3 Luz + 3 Gas); las rutas de Gas
          // siguen existiendo igual, solo se quitaron del sidebar.
          children: analiticaChildren,
        }] : []),
        ...(isApolo && environment.features.contracts && brandAllows('contracts') ? [{
          title: 'Contratos',
          icon: { type: 'apolo' as const, icon: NoteIcon, size: 20 },
          // Un solo ítem: Luz/Gas se filtran dentro de la página con el selector de tipo.
          // La ruta de Gas (Quixotic) sigue existiendo, solo se quitó del sidebar.
          url: '/dashboard/contratos/contratos',
          access: ['contratos:view'],
        }] : []),
        ...(isApolo ? [{
          title: 'Autofacturas',
          icon: { type: 'apolo' as const, icon: NoteIcon, size: 20 },
          url: '/dashboard/autofacturas',
          access: ['autofacturas:view'],
        }] : []),
        ...(environment.features.opportunities && brandAllows('opportunities') ? [{
          title: 'Oportunidades',
          icon: { type: 'apolo' as const, icon: StarIcon, size: 20 },
          access: ['opportunities:view'],
          children: [
            { title: 'Luz', url: '/dashboard/analytics/opportunities/luz', access: ['opportunities:view'] },
            // Gas de oportunidades aún no disponible para Colaboradores.
            ...(isColaborador ? [] : [
              { title: 'Gas', url: '/dashboard/analytics/opportunities/gas', access: ['opportunities:view'] },
            ]),
          ],
        }] : []),
        // Comparador y Consultas SIPS están unidos en una sola pantalla con pestañas
        // (Comparar factura / Consulta SIPS) y selector Luz/Gas — ver ComparatorHubNavComponent.
        ...(brandAllows('comparator') ? [{
          title: 'Comparador',
          icon: { type: 'apolo' as const, icon: ArrowDownBoxIcon, size: 20 },
          url: environment.features.userDetail ? '/dashboard/comparador' : '/dashboard/comparator',
          access: ['comparator:view'],
        }] : []),
        ...(environment.features.myClients && brandAllows('myClients') ? [{
          title: 'Mis clientes',
          icon: { type: 'apolo' as const, icon: UserCircleIcon, size: 20 },
          url: '/dashboard/my-clients',
          access: ['clients:view'],
        }] : []),
        // Solo para marcas con SIPS pero sin Comparador: si no, SIPS es una pestaña del Comparador.
        ...(brandAllows('sips') && !brandAllows('comparator') ? [{
          title: 'Consultas SIPS',
          icon: { type: 'apolo' as const, icon: CompassIcon, size: 20 },
          url: '/dashboard/sips',
          access: ['sips:view'],
        }] : []),
      ],
    },
    {
      section: 'SOPORTE',
      items: [
        ...(ajustesChildren.length > 0 ? [{
          title: 'Ajustes',
          icon: { type: 'apolo' as const, icon: SettingsIcon, size: 20 },
          access: ['settings:view'],
          children: ajustesChildren,
        }] : []),
        // "Soporte" para Colaborador es exclusivo de Apolo — en otros tenants (coexpal/renova/prod)
        // no debe aparecerle, aunque COLABORADOR_PERMISSIONS (compartido entre ambientes) lo incluya.
        ...((isColaborador && !isApolo) || !brandAllows('support') ? [] : [{
          title: 'Soporte',
          icon: { type: 'apolo' as const, icon: SupportIcon, size: 20 },
          url: '/dashboard/support',
          access: ['support:view'],
        }]),
      ],
    },
  ];

  if (isApolo && userId && !isSubUser) {
    sections.push({
      section: '',
      items: [{
        title: 'Mi Perfil',
        icon: { type: 'apolo', icon: UserIcon, size: 20 },
        url: `/dashboard/settings/users/${userId}`,
      }],
    });
  } else if (!isApolo) {
    // Merge SOPORTE items into GENERAL so the sidebar library doesn't pin SOPORTE to the bottom
    const soporteIdx = sections.findIndex(s => s.section === 'SOPORTE');
    if (soporteIdx >= 0) {
      sections[0].items = [...sections[0].items, ...sections[soporteIdx].items];
      sections.splice(soporteIdx, 1);
    }
  }

  return sections;
}

*/
