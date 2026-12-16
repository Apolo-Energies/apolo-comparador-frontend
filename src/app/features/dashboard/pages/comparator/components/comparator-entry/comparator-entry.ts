import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { ComboboxComponent, ComboboxOption } from '@apolo-energies/ui';
import { ComparadorCompareEvent } from '../../comparator-events.model';
import { ComparadorUser } from '../../comparator-ui.model';

const ACCEPT = '.jpg,.jpeg,.png,.webp,.bmp,.tif,.tiff,.pdf';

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
  readonly file = signal<File | null>(null);
  readonly drag = signal(false);
  readonly internalUser = signal('');
  readonly usersAsOptions = computed<ComboboxOption[]>(() => this.users().map(u => ({ id: u.id, name: u.name })));
  readonly userId = computed(() => this.selectedUserId() || this.internalUser());
  readonly needsUser = computed(() => this.showUserSelector() && !this.userId());
  readonly canCompare = computed(() => !!this.file() && !this.loading() && !this.needsUser());
  readonly step = computed(() => !this.file() ? 2 : this.needsUser() ? 2 : 3);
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
    if (f) this.file.set(f);
    el.value = '';
  }
  onDrop(ev: DragEvent): void {
    ev.preventDefault(); this.drag.set(false);
    const f = ev.dataTransfer?.files?.[0];
    if (f) this.file.set(f);
  }
  onDragOver(ev: DragEvent): void { ev.preventDefault(); this.drag.set(true); }
  clear(ev?: Event): void { ev?.stopPropagation(); this.file.set(null); }
  onUser(value: string | number): void { const id = String(value); this.internalUser.set(id); this.userChange.emit(id); }
  go(): void {
    const f = this.file();
    if (!f || !this.canCompare()) return;
    this.compare.emit({ file: f, userId: this.userId() });
  }
}
