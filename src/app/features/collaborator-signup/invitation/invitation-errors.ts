import { HttpErrorResponse } from '@angular/common/http';
import { SignupApiError } from '../signup-errors';
import { SignupBlock } from '../signup.models';

/** Cuerpo de error del backend: { isSuccess:false, error, code?, retryAfterSec?, attemptsLeft? } (+ datos del 409 idempotente). */
export interface ApiErrorBody {
  error?: string;
  message?: string;
  code?: string;
  retryAfterSec?: number;
  attemptsLeft?: number;
  contractId?: string;
  signToken?: string;
}

export function httpStatus(e: unknown): number {
  return e instanceof HttpErrorResponse ? e.status : -1;
}

export function errorBody(e: unknown): ApiErrorBody {
  const body = e instanceof HttpErrorResponse ? e.error : null;
  return body && typeof body === 'object' && !(body instanceof Blob) ? body as ApiErrorBody : {};
}

const MSG = {
  invitationGone: 'Tu invitación ha caducado o ya no es válida. Pide a Apolo Energies que te envíe una nueva.',
  tooLarge:       'Los documentos ocupan demasiado: el máximo es 10 MB por archivo y 25 MB en total.',
  badFormat:      'Algún documento tiene un formato no admitido. Sube archivos PDF o fotos (JPG, PNG, WEBP, HEIC, GIF, BMP, TIFF o AVIF).',
  rateLimited:    'Has hecho demasiados intentos seguidos. Espera unos minutos y vuelve a intentarlo.',
  network:        'No hemos podido conectar con Apolo Energies. Revisa tu conexión e inténtalo de nuevo.',
  server:         'Ha habido un problema en nuestros servidores. Inténtalo de nuevo en unos minutos.',
  invalidLink:    'El enlace de firma ya no es válido. Recarga la página o escríbenos para que te enviemos uno nuevo.',
  notPending:     'Este contrato ya no está pendiente de firma. Recarga la página para ver su estado.',
  documentChanged:'El contrato se ha actualizado mientras lo revisabas. Revísalo de nuevo antes de firmar; no se ha firmado nada.',
  badCode:        'El código de firma ha caducado o ya no es válido. Pide uno nuevo y vuelve a firmar. No se ha firmado nada.',
} as const;

/** GET de la invitación → pantalla de bloqueo. */
export function invitationBlockFor(e: unknown): SignupBlock {
  const status = httpStatus(e);
  if (status === 404 || status === 400) return 'invalidInvitation';
  if (status === 410) return errorBody(e).code === 'expired' ? 'expiredInvitation' : 'invalidInvitation';
  return 'error';
}

/** GET del contrato (contract-signing) al retomar una invitación completada → pantalla de bloqueo. */
export function contractBlockFor(e: unknown): SignupBlock {
  const status = httpStatus(e);
  if (status === 403 || status === 404) return 'invalidInvitation';
  if (status === 410) return 'contractExpired';
  return 'error';
}

function common(e: unknown): SignupApiError {
  const status = httpStatus(e);
  if (status === 0)   return new SignupApiError('network', MSG.network);
  if (status === 429) return new SignupApiError('rateLimited', MSG.rateLimited, errorBody(e).retryAfterSec);
  return new SignupApiError('unknown', MSG.server);
}

/** POST collaborator-invitations/{token}/submit. */
export function submitError(e: unknown): SignupApiError {
  const status = httpStatus(e);
  const body = errorBody(e);
  switch (status) {
    case 400: return new SignupApiError('validation', body.error || body.message || 'Revisa tus datos: hay algún campo que no es válido.');
    case 404:
    case 410: return new SignupApiError('invitationGone', MSG.invitationGone);
    case 413: return new SignupApiError('tooLarge', MSG.tooLarge);
    case 415: return new SignupApiError('validation', MSG.badFormat);
    default:  return common(e);
  }
}

/** POST collaborator-invitations/{token}/documents (correcciones pedidas en la revisión). */
export function correctionsError(e: unknown): SignupApiError {
  const status = httpStatus(e);
  const body = errorBody(e);
  switch (status) {
    case 400: return new SignupApiError('validation', body.error || body.message || 'Revisa los documentos: falta alguno o hay alguno que no corresponde.');
    case 404:
    case 410: return new SignupApiError('invitationGone', MSG.invitationGone);
    case 409: return new SignupApiError('noChangesRequested', 'Ya no tienes correcciones pendientes. Recarga la página para ver el estado de tu alta.');
    case 413: return new SignupApiError('tooLarge', MSG.tooLarge);
    case 415: return new SignupApiError('validation', MSG.badFormat);
    default:  return common(e);
  }
}

/** Errores de la API pública de firma (documento, OTP, firma). */
export function signingError(e: unknown): SignupApiError {
  const status = httpStatus(e);
  const body = errorBody(e);
  if (status === 403 || status === 404) return new SignupApiError('invalidLink', MSG.invalidLink);
  if (status === 409) {
    return body.code === 'document_changed'
      ? new SignupApiError('documentChanged', MSG.documentChanged)
      : new SignupApiError('notPending', MSG.notPending);
  }
  if (status === 400 || status === 422) {
    // Código erróneo/caducado (trae attemptsLeft); otros 400 traen un mensaje de validación en español.
    const validation = typeof body.attemptsLeft !== 'number' && body.error;
    return validation
      ? new SignupApiError('validation', `${body.error} No se ha firmado nada.`)
      : new SignupApiError('badCode', MSG.badCode);
  }
  return common(e);
}

export const DOCUMENT_CHANGED_MESSAGE = MSG.documentChanged;
