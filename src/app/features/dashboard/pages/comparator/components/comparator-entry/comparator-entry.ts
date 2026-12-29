import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ComboboxComponent, ComboboxOption } from '@apolo-energies/ui';
import { ComparadorCompareEvent } from '../../comparator-events.model';
import { ComparadorUser } from '../../comparator-ui.model';

const ACCEPT = '.jpg,.jpeg,.png,.webp,.bmp,.tif,.tiff,.pdf';
const EXTS = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tif', 'tiff', 'pdf'];

type FileState = 'idle' | 'up' | 'ok' | 'error';

/**
 * Entrada del comparador (luz y gas): a la izquierda suministro, colaborador y factura; a la derecha
 * una vista previa de cómo será el resultado. Emite lo mismo que app-comparator-upload, así el flujo
 * de lectura de la factura y de resultados no cambia.
 */
@Component({
  selector: 'app-comparator-entry',
  imports: [RouterLink, ComboboxComponent],
  templateUrl: './comparator-entry.html',
  styleUrl: './comparator-entry.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparatorEntryComponent {
  readonly energy           = input<'luz' | 'gas'>('luz');
  /** Conmutador Luz / Gas: el gas solo existe en Apolo. */
  readonly gasAvailable     = input(true);
  readonly loading          = input(false);
  readonly usersLoading     = input(false);
  readonly showUserSelector = input(false);
  readonly showMultiple     = input(true);
  /** Pestaña «Historial» (mismo acceso que la ruta comparator/historial). */
  readonly showHistory      = input(true);
  readonly users            = input<ComparadorUser[]>([]);
  readonly selectedUserId   = input('');
  readonly compare    = output<ComparadorCompareEvent>();
  readonly userChange = output<string>();

  readonly accept   = ACCEPT;
  readonly luzRoute = '/dashboard/comparator';
  readonly gasRoute = '/dashboard/comparator/gas';
  readonly historyRoute = '/dashboard/comparator/historial';
  readonly sipsRoute = computed(() => this.energy() === 'gas' ? '/dashboard/sips/gas' : '/dashboard/sips');

  private readonly picked = signal<File | null>(null);
  readonly state = signal<FileState>('idle');
  readonly prog  = signal(0);
  readonly err   = signal('');
  readonly drag  = signal(false);
  private timer: ReturnType<typeof setInterval> | null = null;

  /** Archivo válido y ya preparado: solo entonces se puede comparar. */
  readonly file = computed(() => this.state() === 'ok' ? this.picked() : null);
  readonly tile = computed(() => {
    const f = this.picked();
    return f ? { name: f.name, size: fileSize(f) } : null;
  });

  private readonly internalUser = signal('');
  readonly usersAsOptions = computed<ComboboxOption[]>(() => this.users().map(u => ({ id: u.id, name: u.name })));
  readonly userId     = computed(() => this.selectedUserId() || this.internalUser());
  readonly needsUser  = computed(() => this.showUserSelector() && !this.userId());
  readonly canCompare = computed(() => !!this.file() && !this.loading() && !this.needsUser());

  readonly previewLabel = computed(() =>
    this.loading() ? 'Leyendo la factura…'
      : this.file() ? 'Factura lista: pulsa «Comparar factura» para ver el resultado'
      : 'Así verás el resultado');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  pick(ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const f = el.files?.[0] ?? null;
    if (f) this.load(f);
    el.value = '';
  }

  onDrop(ev: DragEvent): void {
    ev.preventDefault();
    this.drag.set(false);
    const f = ev.dataTransfer?.files?.[0];
    if (f) this.load(f);
  }

  onDragOver(ev: DragEvent): void {
    ev.preventDefault();
    this.drag.set(true);
  }

  clear(): void {
    this.stop();
    this.picked.set(null);
    this.state.set('idle');
    this.prog.set(0);
    this.err.set('');
  }

  onUser(value: string | number): void {
    const id = String(value);
    this.internalUser.set(id);
    this.userChange.emit(id);
  }

  go(): void {
    const f = this.file();
    if (!f || !this.canCompare()) return;
    this.compare.emit({ file: f, userId: this.userId() });
  }

  /** Comprueba tipo y tamaño y prepara el archivo en el navegador (no se envía nada hasta comparar). */
  private load(f: File): void {
    this.stop();
    this.picked.set(f);
    this.err.set('');
    this.prog.set(0);
    const ext = (f.name.split('.').pop() ?? '').toLowerCase();
    if (!EXTS.includes(ext)) { this.fail('Formato no admitido.'); return; }
    if (f.size === 0) { this.fail('El archivo está vacío.'); return; }
    this.state.set('up');
    const r = new FileReader();
    r.onprogress = e => { if (e.lengthComputable) this.prog.set(Math.min(95, Math.round(e.loaded / e.total * 95))); };
    r.onerror = () => this.fail('No se ha podido abrir.');
    r.onload = () => {
      // Último tramo corto para que el progreso se vea aunque el archivo cargue al instante.
      this.timer = setInterval(() => {
        const p = this.prog() + 8;
        if (p >= 100) { this.prog.set(100); this.stop(); this.state.set('ok'); } else this.prog.set(p);
      }, 40);
    };
    r.readAsArrayBuffer(f);
  }

  private fail(msg: string): void {
    this.stop();
    this.err.set(msg);
    this.state.set('error');
    this.prog.set(100);
  }

  private stop(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }
}

function fileSize(f: File): string {
  const kb = f.size / 1024;
  return kb > 1024 ? `${(kb / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(kb))} KB`;
}
