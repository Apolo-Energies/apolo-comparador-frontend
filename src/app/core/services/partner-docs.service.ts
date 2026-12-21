import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { VerifyApiCredentialResponse } from '../models/partner-docs.model';

@Injectable({ providedIn: 'root' })
export class PartnerDocsService {
  private http = inject(HttpClient);

  /**
   * Autenticado (JWT del usuario logueado): solo confirma la key si pertenece a
   * SU PROPIA marca — nunca la de otra marca, aunque la key en sí sea válida.
   */
  verifyOwnApiCredential(key: string): Observable<VerifyApiCredentialResponse> {
    return this.http.post<VerifyApiCredentialResponse>(
      `${environment.apiUrl}/brand/api-credentials/verify`,
      { key },
    );
  }

  /**
   * Scalar real, productos + verificar IBAN, con "try it" (ver Program.cs). Se mapea directo
   * sobre `app`, sin el prefijo de tenant (/api/{tenant}/v1) que sí llevan los controllers —
   * por eso se saca ese sufijo de environment.apiUrl en vez de usarlo tal cual. La barra final
   * antes del "?" es a propósito: sin ella, Scalar redirige y el ?key= se pierde en el camino.
   */
  getApiReferenceUrl(key: string): string {
    const base = this.getBaseUrl();
    return `${base}/partner/luz/api-reference/?key=${encodeURIComponent(key)}`;
  }

  /** Alta rápida, solo como referencia — sin botón de "probar" (es producción real). */
  getApiReferenceReadonlyUrl(): string {
    return `${this.getBaseUrl()}/partner/luz/api-reference-readonly/`;
  }

  /**
   * Documentación de la API para colaboradores (todo lo del portal con su clave). Sin ?key=:
   * la clave nunca viaja en una URL (quedaría en el historial y en los logs); se pega en la página.
   */
  getCollaboratorDocsUrl(): string {
    return `${this.getBaseUrl()}/colaboradores/docs/`;
  }

  private getBaseUrl(): string {
    return environment.apiUrl.replace(/\/api\/[^/]+\/v1$/, '');
  }
}
