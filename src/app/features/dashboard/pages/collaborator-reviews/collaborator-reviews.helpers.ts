import { HttpErrorResponse } from '@angular/common/http';
import { ReviewErrorBody, ReviewStatusFilter } from '../../../../core/models/collaborator-review.model';
import { StatusMeta } from '../collaborator-contracts/collaborator-contracts.helpers';

const NEUTRAL = 'bg-muted text-muted-foreground ring-border';

/** Estado de la revisión del alta. */
export function reviewStatusMeta(status: string): StatusMeta {
  switch (status) {
    case 'Pending':          return { label: 'Pendiente de revisión', badge: 'bg-primary-button/15 text-primary-button ring-primary-button/30' };
    case 'ChangesRequested': return { label: 'Corrección pedida',     badge: 'bg-warning/15 text-warning ring-warning/30' };
    case 'Approved':         return { label: 'Aprobada',              badge: 'bg-success/15 text-success ring-success/30' };
    default:                 return { label: status || '—',           badge: NEUTRAL };
  }
}

/** Estado de cada documento. */
export function documentStatusMeta(status: string): StatusMeta {
  switch (status) {
    case 'Validated': return { label: 'Validado',     badge: 'bg-success/15 text-success ring-success/30' };
    case 'Rejected':  return { label: 'Rechazado',    badge: 'bg-danger/15 text-danger ring-danger/30' };
    case 'Uploaded':  return { label: 'Sin revisar',  badge: NEUTRAL };
    default:          return { label: status || '—',  badge: NEUTRAL };
  }
}

export function personTypeLabel(personType: string): string {
  return personType === 'Company' ? 'Empresa' : personType === 'Individual' ? 'Autónomo' : '—';
}

export const REVIEW_FILTERS: { value: ReviewStatusFilter; label: string }[] = [
  { value: 'Pending',          label: 'Pendientes' },
  { value: 'ChangesRequested', label: 'Corrección pedida' },
  { value: 'Approved',         label: 'Aprobadas' },
  { value: 'All',              label: 'Todas' },
];

export function isReviewFilter(v: string | null): v is ReviewStatusFilter {
  return REVIEW_FILTERS.some(f => f.value === v);
}

/** Tipo de vista previa según el content-type (o la extensión si no viene). */
export type PreviewKind = 'image' | 'pdf' | 'heic' | 'other';

export function previewKind(contentType: string | null | undefined, fileName: string | null | undefined): PreviewKind {
  const ct = (contentType ?? '').toLowerCase();
  const name = (fileName ?? '').toLowerCase();
  if (ct.includes('heic') || ct.includes('heif') || /\.(heic|heif)$/.test(name)) return 'heic';
  if (ct === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  // TIFF no se ve en la mayoría de navegadores: se descarga.
  if (ct.includes('tiff') || /\.tiff?$/.test(name)) return 'other';
  if (ct.startsWith('image/') || /\.(jpe?g|jpe|jfif|pjpeg|pjp|png|gif|webp|bmp|avif)$/.test(name)) return 'image';
  return 'other';
}

export function reviewErrorBody(err: unknown): ReviewErrorBody {
  const body = err instanceof HttpErrorResponse ? err.error : null;
  return body && typeof body === 'object' && !(body instanceof Blob) ? body as ReviewErrorBody : {};
}

/** Mensaje para el admin ante un error de una acción de la revisión. */
export function reviewErrorMessage(err: unknown, fallback: string): string {
  const status = err instanceof HttpErrorResponse ? err.status : -1;
  const body = reviewErrorBody(err);
  switch (body.code) {
    case 'already_approved':    return 'Esta alta ya está aprobada: ya no se pueden cambiar los documentos.';
    case 'nothing_rejected':    return 'Rechaza al menos un documento (con su motivo) antes de pedir la corrección.';
    case 'not_ready':           return 'Todavía no se puede aprobar el alta.';
    case 'provisioning_failed': return `No se pudo crear el usuario del colaborador${body.message ? `: ${body.message}` : ''}. El alta sigue pendiente; puedes volver a intentarlo.`;
  }
  if (status === 0)   return 'No se pudo conectar con el servidor. Revisa tu conexión.';
  if (status === 400) return body.error || body.message || 'Revisa los datos e inténtalo de nuevo.';
  if (status === 403) return 'No tienes permiso para revisar altas.';
  if (status === 404) return 'No se ha encontrado el alta o el documento.';
  return fallback;
}
