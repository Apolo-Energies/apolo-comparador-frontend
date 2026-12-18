import { Injectable, signal } from '@angular/core';

export type NocheTone = 'dark' | 'light';
const KEY = 'apolo-noche-tono';

/** Modo negro (por defecto, como el vídeo) o blanco del estilo del vídeo. Se recuerda en este navegador. */
@Injectable({ providedIn: 'root' })
export class NocheToneService {
  readonly tone = signal<NocheTone>((() => { try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } })());
  /** Versión del modo blanco que se está probando (1–4). */
  readonly light = signal((() => { try { return localStorage.getItem('apolo-noche-blanco') || '1'; } catch { return '1'; } })());
  readonly lights = [{ id: '1', l: 'Panel blanco' }, { id: '2', l: 'Papel' }, { id: '3', l: 'Menú negro' }, { id: '4', l: 'Azul Apolo' }];
  setLight(v: string): void {
    this.light.set(v);
    try { localStorage.setItem('apolo-noche-blanco', v); } catch { /* sin almacenamiento */ }
  }
  set(t: NocheTone): void {
    this.tone.set(t);
    try { localStorage.setItem(KEY, t); } catch { /* sin almacenamiento: vale para esta visita */ }
  }
}
