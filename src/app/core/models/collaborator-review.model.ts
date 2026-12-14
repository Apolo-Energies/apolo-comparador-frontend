/**
 * Revisión de la documentación antes de dar de alta a un colaborador invitado (solo Master).
 * Admin: admin/collaborator-reviews. El colaborador corrige desde collaborator-invitations/{token}/documents.
 */

export type ReviewStatus = 'Pending' | 'ChangesRequested' | 'Approved';

export type ReviewStatusFilter = 'All' | ReviewStatus;

export type ReviewDocumentStatus = 'Uploaded' | 'Validated' | 'Rejected';

export type ReviewPersonType = 'Individual' | 'Company';

// ── Listado ─────────────────────────────────────────────────────────────────

export interface ReviewDocumentCounts {
  total:     number;
  validated: number;
  rejected:  number;
  pending:   number;
}

export interface ReviewListItem {
  contractId:         string;
  customerId:         string;
  fullName:           string;
  companyName:        string | null;
  email:              string;
  personType:         ReviewPersonType | string;
  reviewStatus:       ReviewStatus | string;
  signed:             boolean;
  signedAt:           string | null;
  submittedAt:        string | null;
  signatureReference: string | null;
  documents:          ReviewDocumentCounts;
}

export interface ReviewCounts {
  pending:          number;
  changesRequested: number;
  approved:         number;
}

export interface ReviewPage {
  items:    ReviewListItem[];
  total:    number;
  page:     number;
  pageSize: number;
  counts:   ReviewCounts;
}

export interface ReviewQuery {
  status?:   ReviewStatusFilter;
  search?:   string;
  page?:     number;
  pageSize?: number;
}

// ── Detalle ─────────────────────────────────────────────────────────────────

export interface ReviewCollaborator {
  fullName:     string;
  companyName:  string | null;
  personType:   ReviewPersonType | string;
  email:        string;
  phone:        string | null;
  dni:          string | null;
  cif:          string | null;
  legalAddress: string | null;
  postalCode:   string | null;
  city:         string | null;
  bankAccount:  string | null;
}

export interface ReviewDocument {
  id:          string;
  type:        string;
  label:       string;
  status:      ReviewDocumentStatus | string;
  comment:     string | null;
  reviewedAt:  string | null;
  reviewedBy:  string | null;
  uploadedAt:  string | null;
  fileName:    string | null;
  contentType: string | null;
}

export interface ReviewMissingDocument {
  type:  string;
  label: string;
}

export interface ReviewDetail {
  contractId:         string;
  customerId:         string;
  reviewStatus:       ReviewStatus | string;
  signed:             boolean;
  signedAt:           string | null;
  signatureReference: string | null;
  submittedAt:        string | null;
  reviewRequestedAt:  string | null;
  approvedAt:         string | null;
  approvedBy:         string | null;
  collaborator:       ReviewCollaborator;
  documents:          ReviewDocument[];
  missingRequired:    ReviewMissingDocument[];
  canApprove:         boolean;
  /** En español, p. ej. "Falta la firma del contrato", "2 documentos sin validar". */
  blockers:           string[];
  canRequestChanges:  boolean;
}

/** Cuerpo de los errores de las acciones: 409 already_approved / nothing_rejected / not_ready, 502 provisioning_failed. */
export interface ReviewErrorBody {
  code?:     'already_approved' | 'nothing_rejected' | 'not_ready' | 'provisioning_failed' | string;
  message?:  string;
  error?:    string;
  blockers?: string[];
}

// ── Pública (asistente /alta-colaborador?invitacion=…) ──────────────────────

export interface PublicRejectedDocument {
  type:    string;
  label:   string;
  comment: string | null;
}

/** Estado de la revisión que devuelve la invitación (solo si está completada). */
export interface PublicReview {
  status:            ReviewStatus | string;
  message:           string | null;
  rejectedDocuments: PublicRejectedDocument[];
}

/** POST collaborator-invitations/{token}/documents → 200. */
export interface PublicCorrectionsResponse {
  review: PublicReview | null;
}

/** Destinatario del aviso "Nueva alta pendiente de revisión" (GET admin/collaborator-reviews/recipients). */
export interface ReviewRecipient {
  id:        string;
  email:     string;
  createdAt: string;
}

export interface ReviewRecipients {
  recipients: ReviewRecipient[];
  /** A quién llegan los avisos mientras la lista está vacía (lista general del entorno). */
  fallback:   string[];
}
