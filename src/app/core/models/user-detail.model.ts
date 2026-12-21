export interface UserDetail {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  isEnergyExpert: boolean;
  isActive: boolean;
  role: number;
  providerId: number | null;
  customerId: string | null;
  identifier: string | null;
  hasActiveContract: boolean;
  customer: CustomerDetail | null;
  contract: ContractDetail | null;
  commissions: UserDetailCommission[];
  isSubUser: boolean;
  availableActions: string[];
  parentUserId: string | null;
  /** Resuelto siempre fresco contra la base en cada llamada — nunca viene del JWT. */
  brandSlug: string | null;
  /** null = usuario normal de Apolo; con valor, pertenece a esa marca blanca. */
  brandId: string | null;
  /** true solo para el primer usuario creado de la marca (sin padre) — administra sus colaboradores. */
  isBrandOwner: boolean;
  /** true si este colaborador tiene al menos una API key propia activa (sin marca). */
  hasActiveApiCredential: boolean;
}

/** Fila de GET /user/{id}/api-credentials — nunca incluye la key ni su hash. */
export interface UserApiCredential {
  id:          string;
  label?:      string;
  isActive:    boolean;
  createdAt:   string;
  /** Primeros caracteres de la clave (apk_ab12…): sirve para reconocerla sin exponerla. */
  keyPrefix:   string;
  /** Permisos. 'portal' = todo lo del portal; sin 'portal' = API de partners (comparador e IBAN). */
  scopes:      string[];
  expiresAt?:  string | null;
  lastUsedAt?: string | null;
  revokedAt?:  string | null;
}

/** Qué puede hacer la clave: todo el portal (API de colaboradores) o solo la API de partners. */
export type ApiKeyAccess = 'portal' | 'partner';

export interface CreateUserApiCredentialRequest {
  label?:     string;
  /** Sin scopes, el backend da los de la API de partners (comparador e IBAN). */
  scopes?:    string[];
  expiresAt?: string;
}

/**
 * Respuesta de POST /user/{id}/api-credentials. rawKey solo viaja acá, una
 * vez — el backend solo guarda su hash SHA-256 y no se puede recuperar después.
 */
export interface CreateUserApiCredentialResponse {
  id:         string;
  rawKey:     string;
  label?:     string;
  createdAt:  string;
  scopes:     string[];
  expiresAt?: string | null;
}

export interface UserDetailCommission {
  id: string;
  commissionType: CommissionType;
  isActive: boolean;
}

export interface CommissionType {
  id: string;
  percentage: number;
  name: string;
}

export interface CustomerDetail {
  id: string;
  kind: number;
  personType: string;
  firstName: string;
  lastName: string;
  secondLastName: string | null;
  companyName: string | null;
  dni: string | null;
  cif: string | null;
  email: string;
  phone: string;
  userId: string;
  legalAddress: string;
  legalNumber: string | null;
  notificationAddress: string;
  notificationNumber: string | null;
  cityLegal: string | null;
  cityNotification: string | null;
  bankAccount: string;
  postalCodeLegal: string | null;
  postalCodeNotification: string | null;
  createdAt: string;
}

export interface ContractDetail {
  id: string;
  customerId: string;
  signatureRequestId: string | null;
  signatureStatus: string;
  origin: string;
  isActive: boolean;
  startDate: string | null;
  endDate: string | null;
  daysUntilExpiration: number | null;
  documents: ContractDocuments;
  createdAt: string;
}

export interface ContractDocuments {
  required: string[];
  uploaded: ContractDocument[];
  missingTypes: string[];
  completionPercentage: number;
}

export interface ContractDocument {
  id: string;
  contractId: string;
  documentType: string;
  status: string;
  fileUrl: string;
  previewUrl?: string;
  reviewComment: string | null;
  reviewedAt: string | null;
  createdAt: string;
}
