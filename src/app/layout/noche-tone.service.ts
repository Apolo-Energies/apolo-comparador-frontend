import { Injectable, signal } from '@angular/core';

export type NocheTone = 'dark' | 'light';
const KEY = 'apolo-noche-tono';

/** Modo negro (por defecto, como el vídeo) o blanco del estilo del vídeo. Se recuerda en este navegador. */
@Injectable({ providedIn: 'root' })
export class NocheToneService {
  readonly tone = signal<NocheTone>((() => { try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } })());
  set(t: NocheTone): void {
    this.tone.set(t);
    try { localStorage.setItem(KEY, t); } catch { /* sin almacenamiento: vale para esta visita */ }
  }
}
