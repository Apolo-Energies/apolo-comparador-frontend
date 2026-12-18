import { Injectable, signal } from '@angular/core';

export type NocheTone = 'dark' | 'light';
const KEY = 'apolo-noche-tono';

/** Modo negro (por defecto, como el vídeo) o blanco del estilo del vídeo. Se recuerda en este navegador. */
@Injectable({ providedIn: 'root' })
export class NocheToneService {
  readonly tone = signal<NocheTone>((() => { try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } })());
  /** Forma de ocultar el menú lateral que se está probando (1–4). */
  readonly fold = signal((() => { try { return localStorage.getItem('apolo-noche-plegar') || '2'; } catch { return '2'; } })());
  readonly folds = [{ id: '1', l: 'Botón arriba' }, { id: '2', l: 'Asa en el borde' }, { id: '3', l: 'Se abre al pasar' }, { id: '4', l: 'Pestaña lateral' }];
  setFold(v: string): void {
    this.fold.set(v);
    try { localStorage.setItem('apolo-noche-plegar', v); } catch { /* sin almacenamiento */ }
  }
  set(t: NocheTone): void {
    this.tone.set(t);
    try { localStorage.setItem(KEY, t); } catch { /* sin almacenamiento: vale para esta visita */ }
  }
}
