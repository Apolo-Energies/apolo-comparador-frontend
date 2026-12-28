import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { InvitationPersonType, InvitationSubmitResponse, PublicInvitation } from '../models/collaborator-invitation.model';
import { PublicCorrectionsResponse } from '../models/collaborator-review.model';

/**
 * API pública de la invitación de alta (AllowAnonymous; autoriza el token del enlace).
 * tokenExpiryInterceptor trata `/collaborator-invitations/` (salvo `/admin/`) como público:
 * no envía Authorization y un 401 nunca cierra la sesión.
 */
@Injectable({ providedIn: 'root' })
export class PublicCollaboratorInvitationService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/collaborator-invitations`;

  get(token: string): Observable<PublicInvitation> {
    return this.http.get<PublicInvitation>(`${this.base}/${encodeURIComponent(token)}`);
  }

  /** Contrato vigente del tipo de la invitación, en blanco (PDF), para leerlo antes de empezar el alta. `personType` solo cuenta si ella no lo fija. */
  blankContract(token: string, personType: InvitationPersonType): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.base}/${encodeURIComponent(token)}/contract`, {
      params: { personType }, responseType: 'blob', observe: 'response',
    });
  }

  /** multipart/form-data con los mismos nombres de campo que `contracts/create`. */
  submit(token: string, form: FormData): Observable<InvitationSubmitResponse> {
    return this.http.post<InvitationSubmitResponse>(`${this.base}/${encodeURIComponent(token)}/submit`, form);
  }

  /**
   * Sustituye los documentos rechazados en la revisión (solo con la revisión en "corrección pedida").
   * multipart/form-data con los mismos nombres de campo de fichero que `submit`.
   */
  uploadCorrections(token: string, form: FormData): Observable<PublicCorrectionsResponse> {
    return this.http.post<PublicCorrectionsResponse>(`${this.base}/${encodeURIComponent(token)}/documents`, form);
  }
}
