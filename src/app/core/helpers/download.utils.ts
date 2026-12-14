import { HttpResponse } from '@angular/common/http';

/** Nombre de fichero de una cabecera Content-Disposition (prioriza `filename*` RFC 5987). */
export function filenameFromContentDisposition(cd: string | null | undefined): string | null {
  if (!cd) return null;
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)?''([^;\n]+)/.exec(cd);
  if (star?.[1]) {
    try { return decodeURIComponent(star[1].trim().replace(/['"]/g, '')); } catch { /* sigue */ }
  }
  const plain = /filename\s*=\s*((['"]).*?\2|[^;\n]*)/.exec(cd);
  const name = plain?.[1]?.trim().replace(/['"]/g, '');
  return name || null;
}

/** Dispara la descarga de un blob en el navegador. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Descarga una respuesta HTTP de tipo blob usando el nombre de Content-Disposition si viene. */
export function saveBlobResponse(response: HttpResponse<Blob>, fallbackFilename: string): void {
  if (!response.body) return;
  const name = filenameFromContentDisposition(response.headers.get('content-disposition')) ?? fallbackFilename;
  saveBlob(response.body, name);
}

/** SHA-256 en hexadecimal (minúsculas) de un blob. */
export async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}
