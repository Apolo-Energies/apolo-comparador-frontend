import {
  CollaboratorContractRow, CollaboratorContractStatusFilter,
} from '../../../../core/models/collaborator-contract.model';

export interface StatusMeta { label: string; badge: string; }

const NEUTRAL = 'bg-muted text-muted-foreground ring-border';

/** Etiqueta y colores del badge de estado del contrato. */
export function statusMeta(status: string): StatusMeta {
  switch (status) {
    case 'Signed':
    case 'Active':           return { label: 'Firmado',            badge: 'bg-success/15 text-success ring-success/30' };
    case 'ExpiringSoon':     return { label: 'Caduca pronto',      badge: 'bg-warning/15 text-warning ring-warning/30' };
    case 'PendingSignature': return { label: 'Pendiente de firma', badge: 'bg-primary-button/15 text-primary-button ring-primary-button/30' };
    case 'InSignature':      return { label: 'En firma',           badge: 'bg-primary-button/15 text-primary-button ring-primary-button/30' };
    case 'PendingDocuments': return { label: 'Faltan documentos',  badge: 'bg-warning/15 text-warning ring-warning/30' };
    case 'NoContract':       return { label: 'Sin contrato',       badge: NEUTRAL };
    case 'Expired':          return { label: 'Caducado',           badge: 'bg-danger/15 text-danger ring-danger/30' };
    case 'Declined':         return { label: 'Rechazado',          badge: 'bg-danger/15 text-danger ring-danger/30' };
    case 'Cancelled':        return { label: 'Cancelado',          badge: NEUTRAL };
    default:                 return { label: status || '—',        badge: NEUTRAL };
  }
}

export const STATUS_FILTERS: { value: CollaboratorContractStatusFilter; label: string }[] = [
  { value: 'All',              label: 'Todos' },
  { value: 'Signed',           label: 'Firmados' },
  { value: 'PendingSignature', label: 'Pendientes de firma' },
  { value: 'NoContract',       label: 'Sin contrato' },
  { value: 'ExpiringSoon',     label: 'Caducan pronto' },
  { value: 'Expired',          label: 'Caducados' },
  { value: 'Declined',         label: 'Rechazados' },
  { value: 'Cancelled',        label: 'Cancelados' },
];

export function providerLabel(provider: string | null): string {
  switch (provider) {
    case 'InHouse':    return 'Firma propia';
    case 'Signaturit': return 'Signaturit';
    case 'Manual':     return 'Manual';
    default:           return provider || '—';
  }
}

/** Firmó una versión de la plantilla anterior a la vigente. */
export function isOutdated(row: CollaboratorContractRow): boolean {
  return !!row.templateVersion && !!row.latestTemplateVersion && row.templateVersion !== row.latestTemplateVersion;
}

/** Se puede (re)enviar el enlace de firma. */
export function canSendLink(row: CollaboratorContractRow): boolean {
  return !!row.contractId && ['PendingSignature', 'InSignature', 'PendingDocuments'].includes(row.status);
}

/** Caduca en los próximos 30 días (o ya ha caducado). */
export function expiresSoon(iso: string | null): boolean {
  if (!iso) return false;
  return new Date(iso).getTime() - Date.now() < 30 * 24 * 3600 * 1000;
}
