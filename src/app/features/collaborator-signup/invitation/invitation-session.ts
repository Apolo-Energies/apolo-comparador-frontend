import { SignupSession } from '../signup.models';

/**
 * Recuerda en sessionStorage (por pestaña) el expediente creado con cada invitación, para que
 * una recarga retome la revisión y firma. Solo ids/tokens: nunca datos personales ni documentos.
 */
const key = (invitationToken: string) => `apolo.alta-colaborador.${invitationToken}`;

export function loadInvitationSession(invitationToken: string): SignupSession | null {
  try {
    const raw = sessionStorage.getItem(key(invitationToken));
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<SignupSession>;
    return s?.contractId && s?.signToken ? { contractId: s.contractId, signToken: s.signToken } : null;
  } catch {
    return null;
  }
}

export function saveInvitationSession(invitationToken: string, session: SignupSession): void {
  try {
    sessionStorage.setItem(key(invitationToken), JSON.stringify(session));
  } catch { /* almacenamiento no disponible (modo privado…): sin reanudación */ }
}

export function clearInvitationSession(invitationToken: string): void {
  try {
    sessionStorage.removeItem(key(invitationToken));
  } catch { /* nada */ }
}
