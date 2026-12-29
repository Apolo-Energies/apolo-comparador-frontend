export interface CrmVideo {
  title:       string;
  description: string;
  url:         string;
}

export interface SupportFaq {
  question: string;
  answer:   string;
}

export interface SupportTopic {
  /** Id estable para el switch Inicio/CRM/Tarifas Luz/Tarifas Gas/Comparador. */
  key:           string;
  title:         string;
  /** Etiqueta corta del switch (ej. "Tarifas Luz" en vez de "Tarifas De Luz"). */
  switchLabel:   string;
  tag:           string;
  videos?:       CrmVideo[];
  /** Muestra las tarifas activas de Apolo (BD) en vez de vídeos. */
  tariffs?:      'luz' | 'gas';
}

export const CRM_VIDEOS: CrmVideo[] = [
  {
    title:       'Presentación e inicio',
    description: 'Introducción al CRM de Apolo Energies: primeros pasos y navegación general.',
    url:         'https://www.youtube.com/embed/Mh1siN7Im2E',
  },
  {
    title:       'Autofactura',
    description: 'Aprende a gestionar el módulo de autofactura dentro del CRM.',
    url:         'https://www.youtube.com/embed/Kut9_pvgjQA',
  },
  {
    title:       'Carga Rápida',
    description: 'Cómo utilizar la función de carga rápida para agilizar el alta de nuevos clientes.',
    url:         'https://www.youtube.com/embed/HrmmFwVe4zk',
  },
  {
    title:       'Contratos',
    description: 'Gestión y seguimiento de contratos desde el CRM.',
    url:         'https://www.youtube.com/embed/2JYBpzvodJ0',
  },
  {
    title:       'Delegación',
    description: 'Cómo funciona el módulo de delegación y asignación de clientes.',
    url:         'https://www.youtube.com/embed/jRrH7MmV6zY',
  },
  {
    title:       'Facturas',
    description: 'Consulta y gestión de facturas desde el panel del CRM.',
    url:         'https://www.youtube.com/embed/X_Czq_GzT-k',
  },
];

export const SUPPORT_TOPICS: SupportTopic[] = [
  {
    key:         'crm',
    title:       'CRM',
    switchLabel: 'CRM',
    tag:         'Aprende a usar el CRM y todo su potencial',
    videos:      CRM_VIDEOS,
  },
  {
    key:         'luz',
    title:       'Tarifas de luz',
    switchLabel: 'Tarifas Luz',
    tag:         'Productos de luz activos en Apolo',
    tariffs:     'luz',
  },
  {
    key:         'gas',
    title:       'Tarifas de gas',
    switchLabel: 'Tarifas Gas',
    tag:         'Productos de gas activos en Apolo',
    tariffs:     'gas',
  },
  {
    key:         'comparador',
    title:       'Comparador',
    switchLabel: 'Comparador',
    tag:         'Cómo usar el comparador',
    videos: [
      {
        title:       'Comparador',
        description: 'Cómo usar el comparador.',
        url:         'https://www.youtube.com/embed/',
      },
    ],
  },
];

export const SUPPORT_FAQS: SupportFaq[] = [
  {
    question: '¿Cómo puedo sacarle el máximo partido al CRM?',
    answer:   'El CRM te permite gestionar leads, clientes y oportunidades en un solo lugar. Empieza por la lección de Presentación e inicio y sigue la lista de reproducción (6 vídeos).',
  },
  {
    question: '¿Qué es la tarifa 3.0TD y a quién aplica?',
    answer:   'La 3.0TD aplica a consumidores con potencia contratada superior a 15 kW (hasta 450 kW) — normalmente negocios y grandes consumidores. A diferencia de la 2.0TD, reparte el consumo y la potencia en 6 periodos (P1-P6) en vez de 3, con un precio distinto en cada uno.',
  },
  {
    question: '¿Cómo funciona el comparador de tarifas?',
    answer:   'Subes la factura del cliente (o completas los datos a mano), el sistema extrae el consumo por OCR y calcula el ahorro estimado comparando contra las tarifas disponibles. Desde ahí puedes descargar el PDF de la comparativa o pasar directo a la solicitud de alta.',
  },
  {
    question: '¿Cómo se calculan las comisiones por venta?',
    answer:   'Depende del producto: la mayoría de tarifas pagan un porcentaje configurado en tu perfil (o el de tu comercial superior si eres sub-usuario), calculado sobre el consumo anual estimado. Algunos productos de precio fijo (como Snap o Vibra) pagan un importe fijo en euros en vez de un porcentaje.',
  },
];

export const WHATSAPP_NUMBERS: Record<string, string> = {
  renova:  'PENDIENTE_RENOVAE',
  coexpal: 'PENDIENTE_COEXPAL',
};

export const TARIFF_PROVIDER_ID = 1;

/** Builds a YouTube thumbnail URL from an embed URL. */
export function youtubeThumbnail(url: string): string {
  const id = url.split('/').pop()?.split('?')[0] ?? '';
  return `https://img.youtube.com/vi/${id}/mqdefault.jpg`;
}

/** Una URL de embed sin id es un vídeo que aún no está grabado. */
export function hasVideoId(url: string): boolean {
  return !!url.split('/').pop()?.split('?')[0];
}

const TOPIC_ICONS: Record<string, string> = {
  crm:        'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  luz:        'M13 2 4 14h7l-1 8 9-12h-7l1-8z',
  gas:        'M12 22c4 0 7-2.8 7-6.8 0-3.6-2.4-6.2-4.4-8.2-.4 2.2-1.6 3.6-2.9 4.2C11.8 7.6 10.5 4.6 8.4 2 8.6 6 5 8.9 5 15.2 5 19.2 8 22 12 22z',
  comparador: 'M7 4v16M17 4v16M3 8l4-4 4 4M13 16l4 4 4-4',
};

/** Trazo SVG (viewBox 24) del icono de cada tema. */
export function topicIconPath(key: string): string {
  return TOPIC_ICONS[key] ?? 'M12 3v18M3 12h18';
}
