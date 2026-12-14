/** Límites del backend para los documentos: 10 MB por archivo y 25 MB por envío; PDF, JPG, PNG o HEIC. */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const MAX_TOTAL_DOCUMENT_BYTES = 25 * 1024 * 1024;
export const ACCEPTED_DOCUMENT_TYPES = ['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'application/pdf'];

/** Valor del atributo `accept` de los <input type="file">. */
export const DOCUMENT_ACCEPT = [...ACCEPTED_DOCUMENT_TYPES, '.heic', '.heif'].join(',');

/** Motivo por el que no se admite el archivo, o null si vale. */
export function documentFileError(file: File): string | null {
  const okType = ACCEPTED_DOCUMENT_TYPES.includes(file.type) || /\.(jpe?g|png|heic|heif|pdf)$/i.test(file.name);
  if (!okType) return 'Formato no admitido. Sube una foto (JPG, PNG, HEIC) o un PDF.';
  if (file.size > MAX_DOCUMENT_BYTES) return 'El archivo supera los 10 MB.';
  if (file.size === 0) return 'El archivo está vacío.';
  return null;
}

export function formatFileSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function totalTooLargeMessage(totalBytes: number): string {
  return `Entre todos los documentos ocupan ${formatFileSize(totalBytes)} y el máximo son 25 MB. Sustituye alguno por una versión más ligera (por ejemplo, una foto en lugar de un escaneo).`;
}
