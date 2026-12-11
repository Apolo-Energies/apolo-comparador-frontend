import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  DelegacionesResponse,
  AutofacturasDelegacionResponse,
  PorMesResponse,
  AutofacturaDetalleResponse,
  EstadoSincronizacion,
} from '../models/autofactura.model';

@Injectable({ providedIn: 'root' })
export class AutofacturaService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/autofacturas`;

  /** Índice de colaboradores en scope (vista "Por colaborador"). */
  getDelegaciones(): Observable<DelegacionesResponse> {
    return this.http.get<DelegacionesResponse>(`${this.base}/delegaciones`);
  }

  /** Autofacturas REALES de EE de una delegación (al abrir un colaborador). */
  getAutofacturas(idDelegacion: number): Observable<AutofacturasDelegacionResponse> {
    return this.http.get<AutofacturasDelegacionResponse>(`${this.base}/delegacion/${idDelegacion}`);
  }

  /** Tabla plana de autofacturas de un mes (todos los colaboradores en scope). */
  getPorMes(mes: string, targetUserId?: string | null): Observable<PorMesResponse> {
    // Solo Master: las del colaborador elegido en "ver como colaborador".
    const params: Record<string, string> = targetUserId ? { targetUserId } : {};
    return this.http.get<PorMesResponse>(`${this.base}/mes/${mes}`, { params });
  }

  /** Detalle (contratos/comisiones) de una autofactura. */
  getDetalle(idAutoFactura: number): Observable<AutofacturaDetalleResponse> {
    return this.http.get<AutofacturaDetalleResponse>(`${this.base}/${idAutoFactura}/detalle`);
  }

  /** PDF de una autofactura (real de EE o, si falla, generado con los datos). */
  downloadPdf(idAutoFactura: number): Observable<Blob> {
    return this.http.get(`${this.base}/${idAutoFactura}/pdf`, { responseType: 'blob' });
  }

  /** Arranca la sincronización con EE en segundo plano (solo Master). Responde al momento. */
  refresh(): Observable<EstadoSincronizacion> {
    return this.http.post<EstadoSincronizacion>(`${this.base}/refresh`, {});
  }

  /** Estado de la sincronización en curso (solo Master). */
  estadoRefresh(): Observable<EstadoSincronizacion> {
    return this.http.get<EstadoSincronizacion>(`${this.base}/refresh/estado`);
  }
}
