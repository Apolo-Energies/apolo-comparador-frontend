import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { PotentialParent, UserFilters, UserPaged } from '../models/user.model';
import { UserDetail, UserApiCredential, CreateUserApiCredentialResponse, CreateUserApiCredentialRequest } from '../models/user-detail.model';
import { environment } from '../../../environments/environment';
import { Observable } from 'rxjs';

export interface UserPageInit {
  potentialParents: PotentialParent[];
  commissions:      { id: string; name: string; percentage: number; userCommissions: unknown[] }[];
}

export interface CreateUserRequest {
  personType:           number;   // 0 = Individual, 1 = Company
  email:               string;
  role:                number;    // UserRole enum value: Master=1, Collaborator=2, Referrer=4, Tester=8
  name:                string;
  surnames:            string;
  dni?:                string;
  phone?:              string;
  legalAddress?:       string;
  notificationAddress?: string;
  bankAccount?:        string;
  cif?:                string;
  companyName?:        string;
  parentUserId?:       string;
  /** Si el usuario pertenece a una marca blanca (colaborador raíz de esa marca). */
  brandId?:            string;
  /** Comerciales (Delegaciones de EE) del catálogo de la marca a asignar al crear. */
  delegationIds?:      number[];
}

export interface UpdateUserRequest {
  role?:             number;
  isActive?:         boolean;
  isEnergyExpert?:   boolean;
  providerId?:       number;
  delegationIds?:     number[];
  clearDelegations?:  boolean;
}

export interface CreateUserResponse {
  id:             string;
  fullName:       string;
  email:          string;
  role:           string;
  isActive:       boolean;
  isEnergyExpert: boolean;
  providerId:     number;
  providerName:   string;
}

@Injectable({ providedIn: 'root' })
export class UserService {
  private http = inject(HttpClient);

  create(data: CreateUserRequest) {
    return this.http.post<CreateUserResponse>(`${environment.apiUrl}/user`, data);
  }

  patch(id: string, data: UpdateUserRequest) {
    return this.http.patch(`${environment.apiUrl}/user/${id}`, data);
  }

  assignCommission(userID: string, commissionId: string) {
    return this.http.post(`${environment.apiUrl}/user-commission/assign`, { userID, commissionId });
  }

  getByFilters(filters: UserFilters = {}) {
    let params = new HttpParams()
      .set('page',     String(filters.page     ?? 1))
      .set('pageSize', String(filters.pageSize ?? 10));

    if (filters.fullName)       params = params.set('fullName',       filters.fullName);
    if (filters.email)          params = params.set('email',          filters.email);
    if (filters.role)           params = params.set('role',           filters.role);
    if (filters.parentUserId)   params = params.set('parentUserId',   filters.parentUserId);
    if (filters.identifier)     params = params.set('identifier',     filters.identifier);
    if (filters.phone)          params = params.set('phone',          filters.phone);
    if (filters.commissionName) params = params.set('commissionName', filters.commissionName);

    return this.http.get<UserPaged>(`${environment.apiUrl}/user/user-filter`, { params });
  }

  pageInit(): Observable<UserPageInit> {
    return this.http.get<UserPageInit>(`${environment.apiUrl}/user/page-init`);
  }

  getPotentialParents(): Observable<PotentialParent[]> {
    return this.http.get<PotentialParent[]>(`${environment.apiUrl}/user/potential-parents`);
  }

  assignParent(userId: string, parentUserId: string | null): Observable<void> {
    return this.http.patch<void>(`${environment.apiUrl}/user/${userId}/assign-parent`, { parentUserId });
  }

  bulkAssignParent(userIds: string[], parentUserId: string | null): Observable<void> {
    return this.http.post<void>(`${environment.apiUrl}/user/bulk-assign-parent`, { userIds, parentUserId });
  }

  getById(id: string): Observable<UserDetail> {
    return this.http.get<UserDetail>(`${environment.apiUrl}/user/${id}`);
  }

  updateProfile(id: string, data: { fullName: string; email: string; phone?: string }) {
    return this.http.patch(`${environment.apiUrl}/user/${id}`, data);
  }

  downloadExcel(): Observable<Blob> {
    return this.http.post(`${environment.apiUrl}/reports/excel-users-report`, {}, { responseType: 'blob' });
  }

  delete(userId: string): Observable<void> {
    return this.http.delete<void>(`${environment.apiUrl}/user/${userId}`);
  }

  /** Usuarios activos que conservan la contraseña inicial. Solo Master. */
  countDefaultPasswords(): Observable<{ total: number }> {
    return this.http.get<{ total: number }>(`${environment.apiUrl}/user/default-password/count`);
  }

  /** Envía el aviso por correo a esos usuarios (en segundo plano). Solo Master. */
  notifyDefaultPasswords(): Observable<void> {
    return this.http.post<void>(`${environment.apiUrl}/user/default-password/notify`, {});
  }

  /** Metadata de las API keys del colaborador — nunca incluye la key ni su hash. */
  listApiCredentials(id: string): Observable<UserApiCredential[]> {
    return this.http.get<UserApiCredential[]>(`${environment.apiUrl}/user/${id}/api-credentials`);
  }

  /** rawKey solo viaja en esta respuesta, una vez — no se puede recuperar después. */
  createApiCredential(id: string, body: CreateUserApiCredentialRequest): Observable<CreateUserApiCredentialResponse> {
    return this.http.post<CreateUserApiCredentialResponse>(`${environment.apiUrl}/user/${id}/api-credentials`, body);
  }

  /** Revoca (isActive=false), no borra la fila. */
  revokeApiCredential(credentialId: string): Observable<void> {
    return this.http.delete<void>(`${environment.apiUrl}/user/api-credentials/${credentialId}`);
  }
}
