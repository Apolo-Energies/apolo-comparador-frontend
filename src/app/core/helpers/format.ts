/**
 * Formateadores es-ES compartidos (cifras, kW, kWh, fechas cortas) del portal.
 * Una sola instancia de cada Intl.* para todo el portal: crearlos es caro y así el texto es
 * idéntico en todas las pantallas.
 *
 * `useGrouping: 'always'` pone el punto de miles también en números de 4 cifras (1.234), que el
 * modo por defecto de es-ES omite. El tipo de la opción solo está en lib es2023, de ahí el cast.
 */
const GROUP_ALWAYS = { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions;

/** Miles siempre agrupados, hasta 3 decimales (comportamiento por defecto de Intl). */
export const nfGroup = new Intl.NumberFormat('es-ES', GROUP_ALWAYS);
/** Exactamente 1 decimal (porcentajes y MWh del Panel). */
export const nfDec1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Hasta 1 decimal. */
export const nfUpTo1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
/** Hasta 2 decimales (kW, Nm³/h). */
export const nfUpTo2 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });

/** Entero redondeado con miles agrupados: 1.234 */
export const fmtInt = (v: number): string => nfGroup.format(Math.round(v));

const dayShortFmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const dayLongFmt  = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const dayYearFmt  = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const hourFmt     = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });

/** «3 dic» (sin el punto de la abreviatura). */
export const fmtDayShort = (d: Date): string => dayShortFmt.format(d).replace(/\./g, '');
/** «Mié, 3 dic» (sin puntos, primera letra en mayúscula). */
export const fmtDayLong = (d: Date): string => {
  const s = dayLongFmt.format(d).replace(/\./g, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};
/** «3 dic 2026» tal cual lo da Intl (con el punto de la abreviatura si lo pone). */
export const fmtDayYear = (d: Date): string => dayYearFmt.format(d);
/** «09:05». */
export const fmtHour = (d: Date): string => hourFmt.format(d);
