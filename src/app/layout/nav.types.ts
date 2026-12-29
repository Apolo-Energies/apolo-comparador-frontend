import type { UiIconSource } from '@apolo-energies/icons';

/**
 * Estructura del menú del portal (la construye layout.helpers y la pinta side-nav).
 * Antes venía de @apolo-energies/sidebar; el menú ya es propio, así que el tipo también.
 * `access`: permisos que deben coincidir con los roles del usuario (ver hasAccess).
 */
export interface NavChildItem {
  title: string;
  url: string;
  access?: string[];
  icon?: UiIconSource;
}

export interface NavMenuItem {
  title: string;
  url?: string;
  icon?: UiIconSource;
  access?: string[];
  children?: NavChildItem[];
}

export interface NavSection {
  section: string;
  items: NavMenuItem[];
}
