/** Una autofactura (albarán de comisión) REAL de Energy Expert. */
export interface AutofacturaEe {
  idAutoFactura:  number;
  referencia:     string | null;
  periodoInicio:  string | null;   // 'dd/MM/yyyy'
  periodoFin:     string | null;   // 'dd/MM/yyyy'
  mes:            string | null;   // 'YYYY-MM' (de la fecha fin del periodo)
  numLiquidacion: string | null;
  importe:        number;
  iva:            number;
  irpf:           number;
  total:          number;
  estado:         string;
  /** Impuesto aplicado: IVA 21% (EE) o IGIC 7% si el colaborador es de Canarias (CP 35/38). */
  impuesto?:      Impuesto;
  impuestoPct?:   number;
}

export type Impuesto = 'IVA' | 'IGIC';

/** Un colaborador en el índice (vista "Por colaborador"). */
export interface DelegacionIndex {
  idDelegacion:  number;
  razonSocial:   string;
  cif:           string;
  nContratos:    number;
  nAutofacturas: number;
}

export interface DelegacionesResponse {
  scope:        'all' | 'single';
  generadoEn:   string;   // ISO — fecha de la última precarga desde EE
  delegaciones: DelegacionIndex[];
}

/** Autofacturas reales de una delegación. */
export interface AutofacturasDelegacionResponse {
  idDelegacion: number;
  razonSocial:  string;
  cif:          string;
  impuesto?:    Impuesto;
  impuestoPct?: number;
  autofacturas: AutofacturaEe[];
  error?:       string;
}

/** Una fila de la vista plana "Por mes" (autofactura + colaborador). */
export interface AutofacturaFila extends AutofacturaEe {
  idDelegacion: number;
  razonSocial:  string;
  cif:          string;
}

/** Una línea del detalle (contrato/comisión) de una autofactura. */
export interface AutofacturaLineaDetalle {
  fp:          string;
  fecha:       string | null;
  descripcion: string;
  precio:      number;
  ivaPct:      string;
  importe:     number;
}

export interface AutofacturaDetalleResponse {
  idAutoFactura: number;
  referencia:    string | null;
  razonSocial:   string;
  cif:           string;
  iban:          string | null;
  periodoInicio: string | null;
  periodoFin:    string | null;
  baseImponible: number;
  iva:           number;
  irpf:          number;
  total:         number;
  impuesto?:     Impuesto;
  impuestoPct?:  number;
  lineas:        AutofacturaLineaDetalle[];
}

export interface PorMesResponse {
  mes:          string;
  generadoEn:   string;
  totalImporte: number;
  totalIva:     number;
  totalIrpf:    number;
  total:        number;
  autofacturas: AutofacturaFila[];
}

/** Estado de la sincronización con EE (POST /autofacturas/refresh y GET /autofacturas/refresh/estado). */
export interface EstadoSincronizacion {
  enCurso:     boolean;
  iniciadaEn:  string | null;
  /** Fecha del snapshot vigente. */
  generadoEn:  string;
  ultimoError: string | null;
  /** true si esta petición arrancó la sincronización; false si ya había una o se acaba de actualizar. */
  iniciada:    boolean;
}
