import {
  CollaboratorInvitationRow, InvitationStatus, InvitationStatusFilter,
} from '../../../../../core/models/collaborator-invitation.model';
import { StatusMeta } from '../collaborator-contracts.helpers';

/** Estado efectivo: una pendiente con la fecha de caducidad pasada está caducada aunque el backend no lo diga. */
export function invitationStatus(row: CollaboratorInvitationRow): InvitationStatus | string {
  if (row.status === 'Pending' && row.expiresAt && new Date(row.expiresAt).getTime() < Date.now()) return 'Expired';
  return row.status;
}

export function invitationStatusMeta(status: string): StatusMeta {
  switch (status) {
    case 'Pending':   return { label: 'Pendiente',  badge: 'bg-primary-button/15 text-primary-button ring-primary-button/30' };
    case 'Completed': return { label: 'Completada', badge: 'bg-success/15 text-success ring-success/30' };
    case 'Expired':   return { label: 'Caducada',   badge: 'bg-warning/15 text-warning ring-warning/30' };
    case 'Revoked':   return { label: 'Revocada',   badge: 'bg-muted text-muted-foreground ring-border' };
    default:          return { label: status || '—', badge: 'bg-muted text-muted-foreground ring-border' };
  }
}

export const INVITATION_FILTERS: { value: InvitationStatusFilter; label: string }[] = [
  { value: 'All',       label: 'Todas' },
  { value: 'Pending',   label: 'Pendientes' },
  { value: 'Completed', label: 'Completadas' },
  { value: 'Expired',   label: 'Caducadas' },
  { value: 'Revoked',   label: 'Revocadas' },
];

/** Reenviar renueva la caducidad (14 días) con el mismo enlace: no vale para completadas ni revocadas. */
export function canResend(row: CollaboratorInvitationRow): boolean {
  const s = invitationStatus(row);
  return s === 'Pending' || s === 'Expired';
}

export function canRevoke(row: CollaboratorInvitationRow): boolean {
  return canResend(row);
}

/** Caduca en menos de 3 días. */
export function invitationExpiresSoon(row: CollaboratorInvitationRow): boolean {
  if (invitationStatus(row) !== 'Pending' || !row.expiresAt) return false;
  return new Date(row.expiresAt).getTime() - Date.now() < 3 * 24 * 3600 * 1000;
}

export function personTypeLabel(row: CollaboratorInvitationRow): string {
  if (!row.personType) return 'Por elegir';
  return row.personType === 'Company' ? 'Empresa' : 'Persona física';
}
