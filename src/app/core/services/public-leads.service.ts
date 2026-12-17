import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Lead del comparador web: quién descargó la comparativa en apoloenergies.es. */
export interface PublicLead {
  id: string;
  createdAt: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  holderName: string | null;
  holderNif: string | null;
  cups: string | null;
  tariff: string | null;
  product: string | null;
  annualSavings: number | null;
  savingsPercent: number | null;
  hasPdf: boolean;
  emailSent: boolean;
}

export interface PublicLeadsPage {
  items: PublicLead[];
  total: number;
  page: number;
  pageSize: number;
}

/** Pantalla Master "Leads web" (GET /public-leads). */
@Injectable({ providedIn: 'root' })
export class PublicLeadsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/public-leads`;

  list(page: number, pageSize: number, search: string): Observable<PublicLeadsPage> {
    let params = new HttpParams().set('page', page).set('pageSize', pageSize);
    if (search.trim()) params = params.set('search', search.trim());
    return this.http.get<PublicLeadsPage>(this.base, { params });
  }

  /** URL firmada (5 min) del PDF que se descargó el visitante. */
  pdfUrl(id: string): Observable<{ url: string }> {
    return this.http.get<{ url: string }>(`${this.base}/${id}/pdf`);
  }
}
