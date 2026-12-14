import { TourStep } from '../shared/components/onboarding-tour/onboarding-tour.model';

export interface OnboardingTourFlags {
  hasQuickAction: boolean;
}

const sidebarLink = (url: string): TourStep['selector'] => `a[href="${url}"]`;
const sidebarGroup = (title: string): TourStep['textMatch'] => ({ tag: 'lib-sidebar-item', text: title });

/**
 * Pasos del tour para el shell del dashboard. Cubre cada ítem del menú —
 * el service se encarga de saltar automáticamente los que no existan para
 * el rol/tenant del usuario actual (no hace falta duplicar esa lógica acá).
 */
export function buildOnboardingTourSteps(flags: OnboardingTourFlags): TourStep[] {
  const steps: TourStep[] = [
    // Siempre arranca por Soporte — si el rol no tiene acceso, el auto-skip
    // de OnboardingTourService lo salta y el tour sigue por el paso de abajo.
    {
      selector: sidebarLink('/dashboard/support'),
      title: 'Soporte',
      description: 'Encuentra ayuda y soporte si lo necesitas.',
    },
    {
      selector: 'lib-apolo-sidebar',
      title: 'Tu menú de navegación',
      description: 'Aquí encontrarás todas las secciones disponibles. Te las mostramos una por una.',
    },
  ];

  if (flags.hasQuickAction) {
    steps.push({
      selector: 'a[href="/dashboard/fast-discharge/select-type"]',
      title: 'Alta rápida',
      description: 'Desde aquí das de alta a un cliente nuevo en pocos pasos, para luz o gas.',
    });
  }

  steps.push(
    {
      selector: sidebarLink('/dashboard/inicio'),
      title: 'Panel de control',
      description: 'Tu cartera de un vistazo: contratos, firmas pendientes, autofacturas e incidencias.',
    },
    {
      selector: sidebarLink('/dashboard/markets'),
      title: 'Mercado',
      description: 'Revisa indicadores y precios del mercado energético en tiempo real.',
    },
    {
      selector: sidebarLink('/dashboard/resumen'),
      title: 'Resumen',
      description: 'Altas, bajas y reparto de tu cartera en gráficos.',
    },
    {
      selector: sidebarLink('/dashboard/contratos/contratos'),
      title: 'Contratos',
      description: 'Gestiona los contratos de luz y gas: firma, tramitación e incidencias.',
    },
    {
      selector: sidebarLink('/dashboard/autofacturas'),
      title: 'Autofacturas',
      description: 'Consulta y descarga las autofacturas de tus comisiones, mes a mes.',
    },
    {
      textMatch: sidebarGroup('Oportunidades'),
      title: 'Oportunidades',
      description: 'Revisa oportunidades de negocio detectadas automáticamente.',
    },
    {
      textMatch: sidebarGroup('Comparador'),
      title: 'Comparador',
      description: 'Compara ofertas de luz y gas subiendo la factura del cliente.',
    },
    {
      textMatch: sidebarGroup('Consulta SIPS'),
      title: 'Consulta SIPS',
      description: 'Consulta los datos de un punto de suministro: distribuidora, tarifa, potencias y consumos.',
    },
    {
      textMatch: sidebarGroup('Cuenta'),
      title: 'Cuenta',
      description: 'Tu perfil, tu equipo, comisiones y demás ajustes.',
    },
  );

  steps.push({
    selector: 'lib-user-menu',
    title: 'Tu perfil',
    description: 'Desde aquí accedes a tu perfil, puedes volver a ver este tour y cerrar sesión.',
  });

  return steps;
}

export function tourSeenKey(userId: string): string {
  return `apolo-tour-seen-${userId}`;
}

export const TOUR_MENU_ITEM_ID = 'tour';
