import { Injectable, signal } from '@angular/core';

export type NocheTone = 'dark' | 'light';
const KEY = 'apolo-noche-tono';

/** Modo negro (por defecto, como el vídeo) o blanco del estilo del vídeo. Se recuerda en este navegador. */
@Injectable({ providedIn: 'root' })
export class NocheToneService {
  readonly tone = signal<NocheTone>((() => { try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } })());
  /** Forma de poner el logo en el menú que se está probando (1–5). */
  readonly logo = signal((() => { try { return localStorage.getItem('apolo-noche-logo2') || '1'; } catch { return '1'; } })());
  readonly logos = [{ id: '1', l: 'Ancho completo' }, { id: '2', l: 'Mediano' }, { id: '3', l: 'Como el vídeo' }, { id: '4', l: 'Solo el símbolo' }, { id: '5', l: 'Abajo' }];
  setLogo(v: string): void {
    this.logo.set(v);
    try { localStorage.setItem('apolo-noche-logo2', v); } catch { /* sin almacenamiento */ }
  }
  set(t: NocheTone): void {
    this.tone.set(t);
    try { localStorage.setItem(KEY, t); } catch { /* sin almacenamiento: vale para esta visita */ }
  }
}
