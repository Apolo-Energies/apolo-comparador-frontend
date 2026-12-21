/**
 * Vista de prueba (solo Master, 21-12-2026): permite a Javi ver el portal como lo ve un
 * colaborador normal o el administrador de una marca blanca sin cambiar de usuario.
 * Es solo visual (menú, permisos de pantalla, logo y módulos de la marca): el token sigue
 * siendo el del Master, así que los datos que devuelve el backend no cambian.
 */
export type VistaPrueba = 'admin' | 'colaborador' | 'marca';

const K_VISTA = 'apolo-vista';
const K_MARCA = 'apolo-vista-marca';

export function vistaPrueba(): VistaPrueba {
  try {
    const v = localStorage.getItem(K_VISTA);
    return v === 'colaborador' || v === 'marca' ? v : 'admin';
  } catch { return 'admin'; }
}

/** Slug de la marca blanca elegida para la vista «marca» (null = la primera activa). */
export function vistaMarca(): string | null {
  try { return localStorage.getItem(K_MARCA); } catch { return null; }
}

/** Cambia de vista y recarga para que todo el portal se recalcule con ella. */
export function setVistaPrueba(v: VistaPrueba, marca?: string | null): void {
  try {
    if (v === 'admin') localStorage.removeItem(K_VISTA); else localStorage.setItem(K_VISTA, v);
    if (marca) localStorage.setItem(K_MARCA, marca);
  } catch { /* sin almacenamiento: no hay vista de prueba */ }
  location.reload();
}

/**
 * Marcas de la base local, por si el backend local no puede listarlas (sus logos viven en
 * S3 y en local no hay acceso a AWS, así que /brand y /brand/{slug}/config dan error).
 */
export const MARCAS_LOCALES: { id: string; slug: string; name: string; isActive: boolean }[] = [
  { id: 'ce046aa7-3bdf-4762-b3a2-fda8300c673c', slug: 'vibra-colaboradores', name: 'Vibra',              isActive: true },
  { id: '56ca4ab8-db83-4be2-87f0-c4ffe190e7f4', slug: 'sunglow-portal',      name: 'Sunglow renewables', isActive: true },
  { id: 'e22491ea-56bb-4af5-8d21-985caebe945f', slug: 'vibra-energies',      name: 'Vibra Energies',     isActive: true },
  { id: '4cbcc3e0-3867-49ce-b75b-9002495e778a', slug: 'frida-solar',         name: 'Frida Solar',        isActive: true },
  { id: 'b5aca55b-4466-4eb0-848e-678f76b3cab4', slug: 'maestra',             name: 'Maestra',            isActive: true },
  { id: 'e90a6866-f74e-4f4d-9551-75f951150bf5', slug: 'ez-energy',           name: 'EZ Energy',          isActive: true },
  { id: 'bc03c803-7b19-445f-ab99-b7c322dd7301', slug: 'greendog-energies',   name: 'Greendog Energies',  isActive: true },
];
