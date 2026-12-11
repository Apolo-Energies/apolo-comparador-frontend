import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';

// Tipo del registro local (EstadoRechazo del backend): 'activo' = documentación pendiente.
export type TramitacionTipo = 'rechazado' | 'incidencia' | 'activo';
export type TramitacionCierre = 'resuelta' | 'ko' | 'gestionado';

export const TRAMITACION_TIPO_LABELS: Record<TramitacionTipo, string> = {
  activo:     'Falta documentación',
  incidencia: 'Incidencia',
  rechazado:  'Rechazo',
};

/** Estados de EE que cuentan como "en tramitación", en el orden en que se muestran. */
export const ESTADOS_TRAMITACION = [
  'incidencia', 'para_tramitar', 'para_estudio', 'para_firma', 'previo', 'valido', 'ko',
] as const;

export interface TramitacionDocumento {
  id:            string;
  nombreArchivo: string;
  tamanio:       number;
  subidoEn:      string;
}

/** Lo que Operaciones registró en el portal y los documentos que subió el colaborador. */
export interface TramitacionRegistro {
  id:                     string;
  tipo:                   TramitacionTipo;
  /** null = pendiente del colaborador; 'tramitado_de_nuevo' = respondido, pendiente de revisar. */
  resultado:              string | null;
  desde:                  string;
  motivo:                 string | null;
  documentacionNecesaria: string | null;
  documentos:             TramitacionDocumento[];
}

/** Un contrato en tramitación (GET /energy-expert/tramitacion). El estado viene de Energy Expert. */
export interface TramitacionItem {
  idServicio:       number | null;
  clienteNombre:    string | null;
  clienteNif:       string | null;
  cups:             string | null;
  estadoContrato:   string | null;
  fechaEstado:      string | null;
  idDelegacion:     number | null;
  nombreDelegacion: string | null;
  /** "Información Complementaria" de la ficha del servicio en EE (no está en la API). */
  informacionComplementaria: string | null;
  observacionesServicio:     string | null;
  /** null = aún no se ha leído de EE. */
  infoServicioLeidaAt:       string | null;
  registro:         TramitacionRegistro | null;
  /** Solo gas (Quixotic): sin idServicio de EE ni registro de Operaciones. */
  idContratoQuixotic?: string | null;
  /** luz | gas (tarifa RL* o contrato de Quixotic). */
  tipoEnergia?: 'luz' | 'gas';
}

export interface CrearTramitacionRequest {
  idServicio:             number;
  tipo:                   TramitacionTipo;
  motivo?:                string;
  documentacionNecesaria?: string;
}

@Injectable({ providedIn: 'root' })
export class TramitacionService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/energy-expert/tramitacion`;

  getEnTramitacion(): Observable<TramitacionItem[]> {
    return this.http.get<TramitacionItem[]>(this.base);
  }

  /** Solo contratos con incidencia (estado incidencia o registro abierto de Operaciones), del tipo indicado. */
  getIncidencias(tipo?: 'luz' | 'gas', targetUserId?: string | null): Observable<TramitacionItem[]> {
    const params: Record<string, string> = { incidencias: 'true' };
    if (tipo) params['tipo'] = tipo;
    // Solo Master: las del colaborador elegido en "ver como colaborador".
    if (targetUserId) params['targetUserId'] = targetUserId;
    return this.http.get<TramitacionItem[]>(this.base, { params });
  }

  crear(request: CrearTramitacionRequest): Observable<string> {
    return this.http.post<{ id: string }>(this.base, request).pipe(map(r => r.id));
  }

  /** Registra una incidencia o lo que falta en un contrato de gas (id de Quixotic). Solo Master. */
  crearGas(idContratoQuixotic: string, request: Omit<CrearTramitacionRequest, 'idServicio'>): Observable<string> {
    return this.http.post<{ id: string }>(`${this.base}/gas/${encodeURIComponent(idContratoQuixotic)}`, request).pipe(map(r => r.id));
  }

  /** Sube el documento que falta en un contrato de gas; queda "tramitado de nuevo". */
  subirDocumentoGas(idContratoQuixotic: string, file: File): Observable<void> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.post<void>(`${this.base}/gas/${encodeURIComponent(idContratoQuixotic)}/documentos`, form);
  }

  /** Sube el documento que falta en el contrato; queda "tramitado de nuevo". */
  subirDocumento(idServicio: number, file: File): Observable<void> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.post<void>(`${this.base}/servicios/${idServicio}/documentos`, form);
  }

  /** URL firmada y temporal para abrir el documento. */
  getDocumentoUrl(registroId: string, documentoId: string): Observable<string> {
    return this.http.get<{ url: string }>(`${this.base}/${registroId}/documentos/${documentoId}`).pipe(map(r => r.url));
  }

  cerrar(registroId: string, resultado: TramitacionCierre): Observable<void> {
    return this.http.patch<void>(`${this.base}/${registroId}/cerrar`, { resultado });
  }
}
