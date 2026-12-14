import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  ContractSigningInfo, SignContractRequest, SignContractResponse,
  SigningOtpPurpose, SigningOtpSendResponse, SigningOtpVerifyResponse,
} from '../models/contract-signing.model';

/**
 * API pública de firma de contratos (AllowAnonymous). Autoriza contractId + token del enlace.
 * tokenExpiryInterceptor trata `/contract-signing/` como público: no envía Authorization
 * y un 401 nunca cierra la sesión de quien abra el enlace.
 */
@Injectable({ providedIn: 'root' })
export class ContractSigningService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/contract-signing`;

  private params(token: string): HttpParams {
    return new HttpParams().set('token', token);
  }

  getInfo(contractId: string, token: string): Observable<ContractSigningInfo> {
    return this.http.get<ContractSigningInfo>(`${this.base}/${contractId}`, { params: this.params(token) });
  }

  /** PDF congelado sin firmar; la huella del servidor viene en la cabecera X-Document-Sha256. */
  getDocument(contractId: string, token: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.base}/${contractId}/document`, {
      params: this.params(token), responseType: 'blob', observe: 'response',
    });
  }

  sendOtp(contractId: string, token: string, purpose: SigningOtpPurpose): Observable<SigningOtpSendResponse> {
    return this.http.post<SigningOtpSendResponse>(`${this.base}/${contractId}/otp`, { purpose }, { params: this.params(token) });
  }

  verifyOtp(contractId: string, token: string, purpose: SigningOtpPurpose, code: string): Observable<SigningOtpVerifyResponse> {
    return this.http.post<SigningOtpVerifyResponse>(
      `${this.base}/${contractId}/otp/verify`, { purpose, code }, { params: this.params(token) },
    );
  }

  sign(contractId: string, token: string, body: SignContractRequest): Observable<SignContractResponse> {
    return this.http.post<SignContractResponse>(`${this.base}/${contractId}/sign`, body, { params: this.params(token) });
  }

  getSignedDocument(contractId: string, token: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.base}/${contractId}/signed-document`, {
      params: this.params(token), responseType: 'blob', observe: 'response',
    });
  }

  getEvidenceDocument(contractId: string, token: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.base}/${contractId}/evidence-document`, {
      params: this.params(token), responseType: 'blob', observe: 'response',
    });
  }
}
