import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CollaboratorInvitationPage, CollaboratorInvitationQuery, CreateInvitationRequest, CreateInvitationResponse,
} from '../models/collaborator-invitation.model';

/** Invitaciones de alta de colaboradores (solo Master): crear, listar, reenviar y revocar. */
@Injectable({ providedIn: 'root' })
export class CollaboratorInvitationsService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/admin/collaborator-invitations`;

  list(q: CollaboratorInvitationQuery): Observable<CollaboratorInvitationPage> {
    let params = new HttpParams()
      .set('page', String(q.page ?? 1))
      .set('pageSize', String(q.pageSize ?? 25));
    if (q.status && q.status !== 'All') params = params.set('status', q.status);
    if (q.search?.trim())               params = params.set('search', q.search.trim());
    return this.http.get<CollaboratorInvitationPage>(this.base, { params });
  }

  /** Crea la invitación y envía el email (si ya hay una pendiente para ese email, la reenvía). */
  create(body: CreateInvitationRequest): Observable<CreateInvitationResponse> {
    return this.http.post<CreateInvitationResponse>(this.base, body);
  }

  resend(id: string): Observable<void> {
    return this.http.post<void>(`${this.base}/${id}/resend`, {});
  }

  revoke(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/${id}`);
  }
}
