/** Qué tiene que hacer la vista ante un error del backend. */
export type SignupErrorCode =
  | 'invitationGone'   // la invitación caducó o se revocó mientras rellenaba
  | 'invalidLink'      // 403/404 del enlace de firma
  | 'documentChanged'  // 409 document_changed / huella no coincide: hay que revisar de nuevo
  | 'notPending'       // 409 not_pending
  | 'noChangesRequested' // 409 no_changes_requested: ya no hay correcciones pendientes
  | 'badCode'          // código OTP caducado o incorrecto
  | 'validation'       // 400 con mensaje del backend
  | 'tooLarge'
  | 'rateLimited'
  | 'network'
  | 'unknown';

/** Error con un mensaje ya preparado para mostrarlo al colaborador. */
export class SignupApiError extends Error {
  constructor(readonly code: SignupErrorCode, message: string, readonly retryAfterSec?: number) {
    super(message);
  }
}

export function signupErrorMessage(e: unknown, fallback: string): string {
  return e instanceof SignupApiError ? e.message : fallback;
}
