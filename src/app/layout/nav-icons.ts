import { ApoloIconDefinition } from '@apolo-energies/icons';

/**
 * Herramientas del portal: un icono de trazo (viewBox 24) y un color por herramienta.
 * El menú lateral y las tarjetas del Inicio usan este mismo set, así que siempre coinciden.
 * Los colores viven en CSS (`--tool-<clave>`, ver styles.css) porque cambian con el tema.
 */
export type ToolKey =
  | 'inicio' | 'mercado' | 'resumen' | 'contratos' | 'autofacturas'
  | 'oportunidades' | 'comparador' | 'sips' | 'alta' | 'colaboradores' | 'soporte' | 'cuenta';

const PATHS: Record<ToolKey, string> = {
  inicio:        '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  mercado:       '<path d="M3 17l5-5 4 4 8-9"/><path d="M15 7h5v5"/>',
  resumen:       '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
  contratos:     '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  autofacturas:  '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  oportunidades: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.5"/>',
  comparador:    '<path d="M7 4v16M17 4v16M3 8l4-4 4 4M13 16l4 4 4-4"/>',
  sips:          '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M11.5 7.5L9.5 11h3l-2 3.5"/>',
  alta:          '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  colaboradores: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5"/><path d="M19 8v6M16 11h6"/>',
  soporte:       '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 015 .5c0 1.5-2.5 2-2.5 3.5M12 17v.01"/>',
  cuenta:        '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
};

export const TOOL_ICONS = Object.fromEntries(
  Object.entries(PATHS).map(([k, content]) => [k, { viewBox: '0 0 24 24', content }]),
) as Record<ToolKey, ApoloIconDefinition>;

/** Color de la herramienta para usar en estilos en línea o `color-mix`. */
export const toolColor = (key: ToolKey): string => `var(--tool-${key})`;
