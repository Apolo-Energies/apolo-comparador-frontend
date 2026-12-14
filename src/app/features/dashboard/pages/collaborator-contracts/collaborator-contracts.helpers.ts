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

/** Grupos del filtro de estado (igual que CollaboratorContractQuery.InGroup del backend). */
export function matchesStatus(row: CollaboratorContractRow, filter: CollaboratorContractStatusFilter): boolean {
  switch (filter) {
    case 'All':              return true;
    case 'Signed':           return row.status === 'Active' || row.status === 'ExpiringSoon';
    case 'PendingSignature': return ['PendingSignature', 'PendingDocuments', 'InSignature'].includes(row.status);
    default:                 return row.status === filter;
  }
}

/** Filtro de versión: '' = todas; 'current' | 'outdated' | 'none' | una versión exacta. */
export function matchesVersion(row: CollaboratorContractRow, filter: string): boolean {
  const signed = row.templateVersion;
  const latest = row.latestTemplateVersion;
  switch (filter) {
    case '':         return true;
    case 'current':  return !!signed && !!latest && signed === latest;
    case 'outdated': return !!signed && !!latest && signed !== latest;
    case 'none':     return !!row.contractId && !signed;
    default:         return signed === filter;
  }
}

/** Minúsculas y sin tildes, para buscar "jose" y encontrar "José". */
export function normalizeText(value: string | null | undefined): string {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Busca en nombre, empresa, emails (ficha y cuenta), DNI/CIF y referencia de firma. */
export function matchesSearch(row: CollaboratorContractRow, term: string): boolean {
  const t = normalizeText(term.trim());
  if (!t) return true;
  return [row.fullName, row.companyName, row.email, row.accountEmail, row.taxId, row.signatureReference]
    .some(v => normalizeText(v).includes(t));
}

/** Versiones distintas, de la más nueva a la más antigua ("1.10" antes que "1.9"). */
export function distinctVersions(rows: CollaboratorContractRow[]): string[] {
  const set = new Set(rows.map(r => r.templateVersion).filter((v): v is string => !!v));
  return [...set].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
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
