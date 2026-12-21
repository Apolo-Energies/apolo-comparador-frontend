import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { ComboboxComponent, ComboboxOption } from '@apolo-energies/ui';
import { ComparadorCompareEvent } from '../../comparator-events.model';
import { ComparadorUser } from '../../comparator-ui.model';

const ACCEPT = '.jpg,.jpeg,.png,.webp,.bmp,.tif,.tiff,.pdf';
const EXTS = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tif', 'tiff', 'pdf'];

/**
 * Entrada del comparador rediseñada (16-12-2026): elegir suministro, subir la factura y comparar
 * en una sola pantalla. Tres versiones (v): 1 «Pasos», 2 «Soltar», 3 «Dos columnas».
 * Emite lo mismo que app-comparator-upload, así el flujo de OCR y resultados no cambia.
 */
@Component({
  selector: 'app-comparator-entry',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet, ComboboxComponent],
  templateUrl: './comparator-entry.html',
  styleUrl: './comparator-entry.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparatorEntryComponent {
  readonly v                = input('1');
  readonly energy           = input<'luz' | 'gas'>('luz');
  readonly gasAvailable     = input(true);
  readonly loading          = input(false);
  readonly usersLoading     = input(false);
  readonly showUserSelector = input(false);
  readonly showMultiple     = input(true);
  readonly users            = input<ComparadorUser[]>([]);
  readonly selectedUserId   = input('');

  readonly compare    = output<ComparadorCompareEvent>();
  readonly userChange = output<string>();

  readonly accept = ACCEPT;
  private readonly picked = signal<File | null>(null);
  /** Archivo válido y ya preparado: solo entonces se puede comparar. */
  readonly file = computed(() => this.state() === 'ok' ? this.picked() : null);
  readonly state = signal<'idle' | 'up' | 'ok' | 'error'>('idle');
  readonly prog = signal(0);
  readonly err = signal('');
  readonly tile = computed(() => { const f = this.picked(); return f ? { name: f.name, ext: this.fileExt(f), size: this.fileSize(f) } : null; });
  private timer: ReturnType<typeof setInterval> | null = null;
  constructor() { inject(DestroyRef).onDestroy(() => this.stop()); }
  readonly drag = signal(false);
  readonly internalUser = signal('');
  readonly usersAsOptions = computed<ComboboxOption[]>(() => this.users().map(u => ({ id: u.id, name: u.name })));
  readonly userId = computed(() => this.selectedUserId() || this.internalUser());
  readonly needsUser = computed(() => this.showUserSelector() && !this.userId());
  readonly canCompare = computed(() => !!this.file() && !this.loading() && !this.needsUser());
  readonly step = computed(() => !this.file() ? 2 : this.needsUser() ? 2 : 3);
  // Versiones de la entrada para elegir (21-12-2026). Se recuerda la última vista.
  readonly pvs = [
    { id: 'A', label: 'Actual' },
    { id: 'B', label: 'Directa' },
    { id: 'C', label: 'Con vista previa' },
    { id: 'D', label: 'Panel' },
  ];
  readonly pv = signal(typeof localStorage !== 'undefined' ? localStorage.getItem('apolo-cmp-v') ?? 'A' : 'A');
  setPv(id: string): void { this.pv.set(id); try { localStorage.setItem('apolo-cmp-v', id); } catch { /* sin almacenamiento */ } }
  readonly gasRoute = '/dashboard/comparator/gas';
  readonly luzRoute = '/dashboard/comparator';

  fileSize(f: File): string {
    const kb = f.size / 1024;
    return kb > 1024 ? `${(kb / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(kb))} KB`;
  }
  fileExt(f: File): string { return (f.name.split('.').pop() ?? '').toUpperCase().slice(0, 4); }

  pick(ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const f = el.files?.[0] ?? null;
    if (f) this.load(f);
    el.value = '';
  }
  onDrop(ev: DragEvent): void {
    ev.preventDefault(); this.drag.set(false);
    const f = ev.dataTransfer?.files?.[0];
    if (f) this.load(f);
  }
  onDragOver(ev: DragEvent): void { ev.preventDefault(); this.drag.set(true); }
  clear(ev?: Event): void { ev?.preventDefault(); ev?.stopPropagation(); this.stop(); this.picked.set(null); this.state.set('idle'); this.prog.set(0); this.err.set(''); }

  /** Comprueba tipo y tamaño y prepara el archivo en local (lectura en el navegador, sin enviar nada). */
  private load(f: File): void {
    this.stop(); this.picked.set(f); this.err.set(''); this.prog.set(0);
    const ext = (f.name.split('.').pop() ?? '').toLowerCase();
    if (!EXTS.includes(ext)) { this.fail('Formato no admitido.'); return; }
    if (f.size === 0) { this.fail('El archivo está vacío.'); return; }
    this.state.set('up');
    const r = new FileReader();
    r.onprogress = e => { if (e.lengthComputable) this.prog.set(Math.min(95, Math.round(e.loaded / e.total * 95))); };
    r.onerror = () => this.fail('No se ha podido abrir.');
    r.onload = () => {
      // Un pequeño recorrido final para que el progreso se vea aunque el archivo cargue al instante.
      this.timer = setInterval(() => {
        const p = this.prog() + 8;
        if (p >= 100) { this.prog.set(100); this.stop(); this.state.set('ok'); } else this.prog.set(p);
      }, 40);
    };
    r.readAsArrayBuffer(f);
  }
  private fail(msg: string): void { this.stop(); this.err.set(msg); this.state.set('error'); this.prog.set(100); }
  private stop(): void { if (this.timer) { clearInterval(this.timer); this.timer = null; } }
  onUser(value: string | number): void { const id = String(value); this.internalUser.set(id); this.userChange.emit(id); }
  go(): void {
    const f = this.file();
    if (!f || !this.canCompare()) return;
    this.compare.emit({ file: f, userId: this.userId() });
  }
}
