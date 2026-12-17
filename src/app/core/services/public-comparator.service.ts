import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Provider } from '../models/provider.model';
import { OcrResult } from '../models/comparator.model';

/** Cuerpo de POST /public/leads ("Descargar PDF" del comparador de la web). */
export interface PublicLeadRequest {
  publicComparisonId: string | null;
  contactName:  string;
  contactEmail: string;
  contactPhone: string;
  holder: {
    name: string | null; nif: string | null; cups: string | null;
    address: string | null; postalCode: string | null; province: string | null;
  };
  summary: {
    tariff: string; product: string;
    monthlySavings: number; annualSavings: number; savingsPercent: number;
  };
  pdf: unknown;
}

/** Datos que el visitante escribe en "Tus datos". */
export interface PublicLeadContact {
  name:  string;
  email: string;
  phone: string;
}

@Injectable({ providedIn: 'root' })
export class PublicComparatorService {
  private http = inject(HttpClient);

  // ── Tracking ────────────────────────────────────────────────────────────
  register(cups: string | null | undefined, landingSlug?: string | null) {
    const body: { cups: string | null; landingSlug?: string } = { cups: cups ?? null };
    if (landingSlug) body.landingSlug = landingSlug;
    return this.http.post<{ id: string }>(
      `${environment.apiUrl}/public/comparisons`,
      body,
    );
  }

  markContratarClicked(comparisonId: string) {
    return this.http.post<void>(
      `${environment.apiUrl}/public/comparisons/${comparisonId}/contratar-click`,
      {},
    );
  }

  linkContract(comparisonId: string, contractId: string) {
    return this.http.post<void>(
      `${environment.apiUrl}/public/comparisons/${comparisonId}/link-contract`,
      { contractId },
    );
  }

  // ── Widget data ─────────────────────────────────────────────────────────
  getTariffs() {
    return this.http.get<Provider>(`${environment.apiUrl}/public/provider/tariffs`);
  }

  upload(file: File) {
    const form = new FormData();
    form.append('file', file);
    form.append('name', file.name);
    return this.http.post<{ fileId: string; name: string; url: string; createdAt: string; ocrData: OcrResult }>(
      `${environment.apiUrl}/public/files/upload-and-process`,
      form,
    );
  }

  downloadPdf(payload: unknown) {
    return this.http.post(
      `${environment.apiUrl}/public/comparison-history/pdf`,
      payload,
      { responseType: 'blob' },
    );
  }

  /** Registra el lead y devuelve el PDF de la comparativa (blob). 400 = datos inválidos, 429 = demasiados intentos. */
  createLead(body: PublicLeadRequest) {
    return this.http.post(`${environment.apiUrl}/public/leads`, body, { responseType: 'blob' });
  }
}
