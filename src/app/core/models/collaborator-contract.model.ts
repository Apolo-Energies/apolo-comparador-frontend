/** Contratos de colaboradores (admin, solo Master): GET admin/collaborator-contracts. */

export type CollaboratorContractStatus =
  | 'PendingSignature' | 'Signed' | 'NoContract' | 'Expired'
  | 'ExpiringSoon' | 'Declined' | 'Cancelled' | 'Active' | 'PendingDocuments' | 'InSignature';

export type CollaboratorContractStatusFilter =
  | 'All' | 'PendingSignature' | 'Signed' | 'NoContract' | 'Expired'
  | 'ExpiringSoon' | 'Declined' | 'Cancelled';

export type CollaboratorPersonType = 'Individual' | 'Company';

export type SignatureProvider = 'InHouse' | 'Signaturit' | 'Manual';

export interface CollaboratorContractRow {
  customerId:            string | null;
  userId:                string | null;
  contractId:            string | null;
  fullName:              string;
  companyName:           string | null;
  email:                 string;
  personType:            CollaboratorPersonType | null;
  status:                CollaboratorContractStatus | string;
  templateCode:          string | null;
  templateVersion:       string | null;
  latestTemplateVersion: string | null;
  signatureProvider:     SignatureProvider | string | null;
  signedAt:              string | null;
  createdAt:             string | null;
  expiresAt:             string | null;
  hasSignedDocument:     boolean;
  hasEvidenceDocument:   boolean;
  lastNotifiedAt:        string | null;
  signatureReference?:   string | null;
}

export interface CollaboratorContractSummary {
  total:            number;
  signed:           number;
  pendingSignature: number;
  noContract:       number;
  expired:          number;
}

export interface CollaboratorContractPage {
  items:      CollaboratorContractRow[];
  totalCount: number;
  page:       number;
  pageSize:   number;
  totalPages: number;
  summary:    CollaboratorContractSummary;
}

export interface CollaboratorContractQuery {
  status?:     CollaboratorContractStatusFilter;
  search?:     string;
  personType?: CollaboratorPersonType | '';
  page?:       number;
  pageSize?:   number;
}
