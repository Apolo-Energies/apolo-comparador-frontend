import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ReviewDetail, ReviewPage, ReviewQuery, ReviewRecipients } from '../models/collaborator-review.model';

/**
 * Revisión de altas de colaboradores (solo Master): validar/rechazar cada documento,
 * pedir correcciones y aprobar el alta (crea el usuario y su acceso).
 */
@Injectable({ providedIn: 'root' })
export class CollaboratorReviewsService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/admin/collaborator-reviews`;

  list(q: ReviewQuery): Observable<ReviewPage> {
    let params = new HttpParams()
      .set('status', q.status ?? 'Pending')
      .set('page', String(q.page ?? 1))
      .set('pageSize', String(q.pageSize ?? 20));
    if (q.search?.trim()) params = params.set('search', q.search.trim());
    return this.http.get<ReviewPage>(this.base, { params });
  }

  /** Quién recibe el aviso de nueva alta pendiente de revisión. */
  recipients(): Observable<ReviewRecipients> {
    return this.http.get<ReviewRecipients>(`${this.base}/recipients`);
  }

  addRecipient(email: string): Observable<ReviewRecipients> {
    return this.http.post<ReviewRecipients>(`${this.base}/recipients`, { email });
  }

  removeRecipient(id: string): Observable<ReviewRecipients> {
    return this.http.delete<ReviewRecipients>(`${this.base}/recipients/${id}`);
  }

  get(contractId: string): Observable<ReviewDetail> {
    return this.http.get<ReviewDetail>(`${this.base}/${contractId}`);
  }

  /** Bytes del documento (vista previa inline). Pasa por el interceptor de auth: el token va en la cabecera. */
  file(contractId: string, documentId: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.doc(contractId, documentId)}/file`, {
      params: new HttpParams().set('download', 'false'),
      responseType: 'blob',
      observe: 'response',
    });
  }

  validate(contractId: string, documentId: string): Observable<ReviewDetail> {
    return this.http.post<ReviewDetail>(`${this.doc(contractId, documentId)}/validate`, {});
  }

  reject(contractId: string, documentId: string, comment: string): Observable<ReviewDetail> {
    return this.http.post<ReviewDetail>(`${this.doc(contractId, documentId)}/reject`, { comment });
  }

  /** Vuelve el documento a "subido" (sin revisar). */
  reset(contractId: string, documentId: string): Observable<ReviewDetail> {
    return this.http.post<ReviewDetail>(`${this.doc(contractId, documentId)}/reset`, {});
  }

  /** Envía al colaborador el email con los documentos rechazados y el enlace para corregirlos. */
  requestChanges(contractId: string, message: string | null): Observable<ReviewDetail> {
    return this.http.post<ReviewDetail>(`${this.base}/${contractId}/request-changes`, { message });
  }

  /** Crea el usuario, la delegación en EnergyExpert y envía el email de acceso. */
  approve(contractId: string): Observable<ReviewDetail> {
    return this.http.post<ReviewDetail>(`${this.base}/${contractId}/approve`, {});
  }

  private doc(contractId: string, documentId: string): string {
    return `${this.base}/${contractId}/documents/${documentId}`;
  }
}
