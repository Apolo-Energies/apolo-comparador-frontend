/**
 * Límites del backend para los documentos: 10 MB por archivo y 25 MB por envío; PDF o casi cualquier foto
 * (JPEG y variantes como .jfif, PNG, WEBP, GIF, BMP, TIFF, HEIC/HEIF, AVIF). SVG no: puede llevar código.
 */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const MAX_TOTAL_DOCUMENT_BYTES = 25 * 1024 * 1024;
export const ACCEPTED_DOCUMENT_TYPES = [
  'application/pdf',
  'image/jpeg', 'image/pjpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/x-ms-bmp',
  'image/tiff', 'image/heic', 'image/heif', 'image/avif',
];
const ACCEPTED_EXTENSIONS = [
  '.pdf', '.jpg', '.jpeg', '.jpe', '.jfif', '.pjpeg', '.pjp', '.png', '.webp', '.gif', '.bmp',
  '.tif', '.tiff', '.heic', '.heif', '.avif',
];
const EXTENSION_PATTERN = new RegExp(`(${ACCEPTED_EXTENSIONS.map(e => e.replace('.', '\\.')).join('|')})$`, 'i');

/** Valor del atributo `accept` de los <input type="file">: tipos y extensiones (algunos sistemas no dan el tipo de .jfif o .heic). */
export const DOCUMENT_ACCEPT = [...ACCEPTED_DOCUMENT_TYPES, ...ACCEPTED_EXTENSIONS].join(',');

/** Motivo por el que no se admite el archivo, o null si vale. */
export function documentFileError(file: File): string | null {
  const okType = ACCEPTED_DOCUMENT_TYPES.includes(file.type) || EXTENSION_PATTERN.test(file.name);
  if (!okType) return 'Formato no admitido. Sube un PDF o una foto (JPG, PNG, WEBP, HEIC, GIF, BMP, TIFF o AVIF).';
  if (file.size > MAX_DOCUMENT_BYTES) return 'El archivo supera los 10 MB.';
  if (file.size === 0) return 'El archivo está vacío.';
  return null;
}

/** Fotos que el navegador puede mostrar como miniatura (HEIC y TIFF no). */
export function isBrowserPreviewableImage(file: File): boolean {
  const type = file.type.toLowerCase();
  if (type) return ['image/jpeg', 'image/pjpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'].includes(type);
  return /\.(jpe?g|jpe|jfif|pjpeg|pjp|png|webp|gif|bmp|avif)$/i.test(file.name);
}

export function formatFileSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function totalTooLargeMessage(totalBytes: number): string {
  return `Entre todos los documentos ocupan ${formatFileSize(totalBytes)} y el máximo son 25 MB. Sustituye alguno por una versión más ligera (por ejemplo, una foto en lugar de un escaneo).`;
}
