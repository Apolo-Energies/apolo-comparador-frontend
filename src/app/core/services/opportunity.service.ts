import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  ComparisonsPaged,
  OpportunityBoardResponse,
  OpportunityDetail,
  OpportunityFilters,
  OpportunityPaged,
  OpportunitySidebarBadges,
  OpportunityStatus,
  OpportunitySummary,
  parseOpportunityStatus,
} from '../models/opportunity.model';
import { CollaboratorScopeService } from './collaborator-scope.service';

function normalizeSummary<T extends { status: unknown }>(s: T): T & { status: OpportunityStatus } {
  return { ...s, status: parseOpportunityStatus(s.status as string | number) };
}

function localDateToIsoStart(date: string): string {
  return new Date(`${date}T00:00:00`).toISOString();
}

function localDateToIsoEndExclusive(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return d.toISOString();
}

@Injectable({ providedIn: 'root' })
export class OpportunityService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/opportunities`;
  private scope = inject(CollaboratorScopeService);

  /** Selector "Colaborador" de la cabecera (Master): todas las consultas se limitan a ese usuario. */
  private withTarget(params: HttpParams): HttpParams {
    const id = this.scope.selected()?.id;
    return id ? params.set('targetUserId', id) : params;
  }

  list(filters: OpportunityFilters = {}): Observable<OpportunityPaged> {
    let params = new HttpParams()
      .set('page',     String(filters.page     ?? 1))
      .set('pageSize', String(filters.pageSize ?? 20));

    if (filters.cups)                  params = params.set('cups',              filters.cups);
    if (filters.status !== undefined)  params = params.set('status',            String(filters.status));
    if (filters.startDate)             params = params.set('startDate',         localDateToIsoStart(filters.startDate));
    if (filters.endDate)               params = params.set('endDate',           localDateToIsoEndExclusive(filters.endDate));
    if (filters.clientName)            params = params.set('clientName',        filters.clientName);
    if (filters.clientNif)             params = params.set('clientNif',         filters.clientNif);
    if (filters.createdByFullName)     params = params.set('createdByFullName', filters.createdByFullName);
    if (filters.createdByEmail)        params = params.set('createdByEmail',    filters.createdByEmail);
    if (filters.searchTerm)            params = params.set('searchTerm',        filters.searchTerm);
    if (filters.energyType !== undefined) params = params.set('energyType',     String(filters.energyType));

    return this.http.get<OpportunityPaged>(this.base, { params: this.withTarget(params) }).pipe(
      map(res => ({
        ...res,
        items: res.items.map(normalizeSummary),
      })),
    );
  }

  // Página 1 de las 4 columnas + badges del sidebar en una sola llamada.
  board(filters: OpportunityFilters = {}): Observable<OpportunityBoardResponse> {
    let params = new HttpParams()
      .set('pageSize', String(filters.pageSize ?? 20));

    if (filters.cups)                     params = params.set('cups',              filters.cups);
    if (filters.startDate)                params = params.set('startDate',         localDateToIsoStart(filters.startDate));
    if (filters.endDate)                  params = params.set('endDate',           localDateToIsoEndExclusive(filters.endDate));
    if (filters.clientName)               params = params.set('clientName',        filters.clientName);
    if (filters.clientNif)                params = params.set('clientNif',         filters.clientNif);
    if (filters.createdByFullName)        params = params.set('createdByFullName', filters.createdByFullName);
    if (filters.createdByEmail)           params = params.set('createdByEmail',    filters.createdByEmail);
    if (filters.searchTerm)               params = params.set('searchTerm',        filters.searchTerm);
    if (filters.energyType !== undefined) params = params.set('energyType',        String(filters.energyType));

    return this.http.get<OpportunityBoardResponse>(`${this.base}/board`, { params: this.withTarget(params) }).pipe(
      map(res => ({
        ...res,
        columns: res.columns.map(col => ({
          ...col,
          status: parseOpportunityStatus(col.status as unknown as string | number),
          items:  col.items.map(normalizeSummary),
        })),
      })),
    );
  }

  summary(): Observable<OpportunitySidebarBadges> {
    return this.http.get<OpportunitySidebarBadges>(`${this.base}/summary`, { params: this.withTarget(new HttpParams()) });
  }

  getById(id: string, page = 1, pageSize = 20): Observable<OpportunityDetail> {
    const params = new HttpParams()
      .set('page', String(page))
      .set('pageSize', String(pageSize));
    return this.http.get<OpportunityDetail>(`${this.base}/${id}`, { params }).pipe(
      map(res => ({
        ...res,
        summary: normalizeSummary(res.summary),
      })),
    );
  }

  getComparisons(id: string, page = 1, pageSize = 20): Observable<ComparisonsPaged> {
    const params = new HttpParams()
      .set('page', String(page))
      .set('pageSize', String(pageSize));
    return this.http.get<ComparisonsPaged>(`${this.base}/${id}/comparisons`, { params });
  }

  updateStatus(id: string, status: OpportunityStatus): Observable<OpportunitySummary> {
    return this.http.patch<OpportunitySummary>(`${this.base}/${id}/status`, { status }).pipe(
      map(normalizeSummary),
    );
  }

  downloadComparisonPdf(comparisonId: string): Observable<Blob> {
    return this.http.get(
      `${environment.apiUrl}/comparison-history/${comparisonId}/pdf`,
      { responseType: 'blob' }
    );
  }
}
