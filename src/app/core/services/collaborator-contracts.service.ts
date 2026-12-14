import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CollaboratorContractPage, CollaboratorContractQuery } from '../models/collaborator-contract.model';

/** Contratos de colaboradores (solo Master): listado, descargas, ZIP y reenvío del enlace de firma. */
/** Lo que acepta el backend como página máxima (CollaboratorContractsAdminUseCase.MaxPageSize). */
export const MAX_LIST = 1000;

@Injectable({ providedIn: 'root' })
export class CollaboratorContractsService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/admin/collaborator-contracts`;

  private filterParams(q: CollaboratorContractQuery): HttpParams {
    let params = new HttpParams();
    if (q.status && q.status !== 'All') params = params.set('status', q.status);
    if (q.search?.trim())               params = params.set('search', q.search.trim());
    if (q.personType)                   params = params.set('personType', q.personType);
    if (q.version)                      params = params.set('version', q.version);
    return params;
  }

  /** Todos los colaboradores de una vez (son pocos): la pantalla filtra y pagina en el navegador. */
  listAll(): Observable<CollaboratorContractPage> {
    const params = new HttpParams().set('page', '1').set('pageSize', String(MAX_LIST));
    return this.http.get<CollaboratorContractPage>(this.base, { params });
  }

  list(q: CollaboratorContractQuery): Observable<CollaboratorContractPage> {
    const params = this.filterParams(q)
      .set('page', String(q.page ?? 1))
      .set('pageSize', String(q.pageSize ?? 25));
    return this.http.get<CollaboratorContractPage>(this.base, { params });
  }

  downloadSigned(contractId: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.base}/${contractId}/signed-document`, { responseType: 'blob', observe: 'response' });
  }

  downloadEvidence(contractId: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.base}/${contractId}/evidence-document`, { responseType: 'blob', observe: 'response' });
  }

  /** ZIP con los PDF firmados (y certificados) del filtro actual; máximo 500 contratos. */
  exportZip(q: CollaboratorContractQuery): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.base}/export`, { params: this.filterParams(q), responseType: 'blob', observe: 'response' });
  }

  sendSigningLink(contractId: string): Observable<void> {
    return this.http.post<void>(`${this.base}/${contractId}/send-signing-link`, {});
  }
}
