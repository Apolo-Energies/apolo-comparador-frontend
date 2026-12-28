/**
 * Invitaciones para darse de alta como colaborador.
 * Admin (solo Master): admin/collaborator-invitations. Pública (enlace del email): collaborator-invitations/{token}.
 */

import type { PublicReview } from './collaborator-review.model';

export type InvitationPersonType = 'Individual' | 'Company';

/** "Expired" lo deriva el backend (Pending con ExpiresAt pasado). */
export type InvitationStatus = 'Pending' | 'Completed' | 'Expired' | 'Revoked';

export type InvitationStatusFilter = 'All' | InvitationStatus;

// ── Admin ───────────────────────────────────────────────────────────────────

export interface CreateInvitationRequest {
  fullName:     string;
  email:        string;
  personType:   InvitationPersonType;
  companyName?: string | null;
  message?:     string | null;
}

export interface CreateInvitationResponse {
  id:        string;
  expiresAt: string;
}

export interface CollaboratorInvitationRow {
  id:          string;
  fullName:    string;
  email:       string;
  /** null: por elegir (invitación creada desde HubSpot, lo decide el colaborador). */
  personType:  InvitationPersonType | null;
  companyName: string | null;
  status:      InvitationStatus | string;
  createdAt:   string;
  expiresAt:   string;
  lastSentAt:  string | null;
  sendCount:   number;
  completedAt: string | null;
  contractId:  string | null;
}

export interface CollaboratorInvitationPage {
  items:      CollaboratorInvitationRow[];
  totalCount: number;
  page:       number;
  pageSize:   number;
  totalPages: number;
}

export interface CollaboratorInvitationQuery {
  status?:   InvitationStatusFilter;
  search?:   string;
  page?:     number;
  pageSize?: number;
}

// ── Pública (asistente /alta-colaborador?invitacion=…) ──────────────────────

export interface PublicInvitation {
  fullName:    string;
  email:       string;
  /** null: por elegir (invitación creada desde HubSpot, lo decide el colaborador). */
  personType:  InvitationPersonType | null;
  companyName: string | null;
  status:      InvitationStatus | string;
  expiresAt:   string;
  /** Solo si status === 'Completed': para retomar la firma. */
  contractId?: string | null;
  signToken?:  string | null;
  /** Revisión de la documentación (solo si status === 'Completed'; null en altas anteriores a la revisión). */
  review?:     PublicReview | null;
}

/** Respuesta de POST collaborator-invitations/{token}/submit (y del 409 idempotente). */
export interface InvitationSubmitResponse {
  contractId: string;
  signToken:  string;
}
