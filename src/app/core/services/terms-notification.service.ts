import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  SendTermsNotificationRequest, SendTermsNotificationResponse, TermsNotificationDetail,
  TermsNotificationPage, TermsNotificationPreview,
} from '../models/terms-notification.model';

/** Avisos informativos de cambios del contrato a los colaboradores (solo Master). */
@Injectable({ providedIn: 'root' })
export class TermsNotificationService {
  private http = inject(HttpClient);
  private api = environment.apiUrl;

  list(page = 1, pageSize = 25): Observable<TermsNotificationPage> {
    const params = new HttpParams().set('page', String(page)).set('pageSize', String(pageSize));
    return this.http.get<TermsNotificationPage>(`${this.api}/terms-notifications`, { params });
  }

  get(id: string): Observable<TermsNotificationDetail> {
    return this.http.get<TermsNotificationDetail>(`${this.api}/terms-notifications/${id}`);
  }

  /** Email tal y como lo recibirán los colaboradores, y a cuántos se enviaría. */
  preview(templateId: string, summary: string, includePending: boolean, subject?: string): Observable<TermsNotificationPreview> {
    let params = new HttpParams().set('summary', summary).set('includePending', String(includePending));
    if (subject?.trim()) params = params.set('subject', subject.trim());
    return this.http.get<TermsNotificationPreview>(`${this.api}/contract-templates/${templateId}/notify/preview`, { params });
  }

  send(templateId: string, body: SendTermsNotificationRequest): Observable<SendTermsNotificationResponse> {
    return this.http.post<SendTermsNotificationResponse>(`${this.api}/contract-templates/${templateId}/notify`, body);
  }
}
