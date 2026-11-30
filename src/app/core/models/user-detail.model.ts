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
