import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { MessageService } from 'primeng/api';
import { Dialog } from 'primeng/dialog';
import {
  TRAMITACION_TIPO_LABELS, TramitacionCierre, TramitacionDocumento, TramitacionItem,
  TramitacionService, TramitacionTipo,
} from '../../../../../../core/services/tramitacion.service';
import { QuixoticContractService } from '../../../../../../core/services/quixotic-contract.service';
import { estadoCls, estadoLabel, fmtDate } from '../../contracts-utils';

const PAGE_SIZE = 50;

/**
 * Pestaña "Incidencias": contratos del suministro elegido (Luz/Gas) en estado incidencia en Energy Expert
 * o con un registro abierto de Operaciones (de la BD, sync horario). El colaborador sube lo que falte;
 * Operaciones ve qué se ha subido ("Tramitado de nuevo") y lo cierra.
 */
@Component({
  selector: 'app-tramitacion-panel',
  standalone: true,
  imports: [Dialog],
  templateUrl: './tramitacion-panel.html',
  styleUrl: './tramitacion-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TramitacionPanelComponent {
  readonly items    = input<TramitacionItem[]>([]);
  /** Suministro elegido en la barra (Todos = ''), para el mensaje del vacío. */
  readonly tipo     = input<'luz' | 'gas' | ''>('');
  readonly loading  = input(false);
  readonly isMaster = input(false);
  /** Algo cambió (documento subido, registro cerrado): el padre recarga la lista. */
  readonly changed  = output<void>();

  private readonly tramitacion = inject(TramitacionService);
  private readonly toast       = inject(MessageService);
  private readonly quixoticContracts = inject(QuixoticContractService);

  readonly busqueda = signal('');
  readonly visibles = signal(PAGE_SIZE);

  /** Clave del contrato que se está subiendo (uploadKey). */
  readonly uploadingId = signal<string | null>(null);
  readonly closingId   = signal<string | null>(null);
  readonly downloadingGas = signal<string | null>(null);

  readonly fmtDate     = fmtDate;
  readonly estadoCls   = estadoCls;
  readonly estadoLabel = estadoLabel;

  readonly filtrados = computed(() => {
    const q = this.normalizar(this.busqueda());
    return this.items().filter(i => {
      if (!q) return true;
      return [i.clienteNombre, i.clienteNif, i.cups, i.idServicio?.toString(), i.nombreDelegacion, i.informacionComplementaria]
        .some(v => v && this.normalizar(v).includes(q));
    });
  });

  readonly pagina = computed(() => this.filtrados().slice(0, this.visibles()));

  setBusqueda(q: string): void {
    this.busqueda.set(q);
    this.visibles.set(PAGE_SIZE);
  }

  mostrarMas(): void {
    this.visibles.update(v => v + PAGE_SIZE);
  }

  tipoLabel(tipo: TramitacionTipo): string {
    return TRAMITACION_TIPO_LABELS[tipo] ?? tipo;
  }

  /** Contrato de gas: la URL viene firmada con Content-Disposition attachment, el navegador la descarga. */
  descargarContratoGas(item: TramitacionItem): void {
    const id = item.idContratoQuixotic;
    if (!id) return;
    this.downloadingGas.set(id);
    this.quixoticContracts.getDocument(id).subscribe({
      next: doc => {
        this.downloadingGas.set(null);
        const a = document.createElement('a');
        a.href = doc.publicUrl;
        a.download = doc.fileName;
        a.rel = 'noopener noreferrer';
        a.click();
      },
      error: err => {
        this.downloadingGas.set(null);
        this.notify('error', 'Contrato no disponible',
          err?.status === 404 ? 'Este contrato de gas aún no tiene documento en Quixotic.'
                              : 'No se pudo obtener el contrato desde Quixotic.');
      },
    });
  }

  /** El colaborador ya subió algo y falta que Operaciones lo revise. */
  isTramitadoDeNuevo(item: TramitacionItem): boolean {
    return item.registro?.resultado === 'tramitado_de_nuevo';
  }

  /** Primario mientras no se ha subido nada; secundario ("Subir otro") cuando ya se respondió. */
  uploadCls(item: TramitacionItem): string {
    const base = this.isTramitadoDeNuevo(item)
      ? 'border border-border text-foreground hover:bg-accent'
      : 'bg-primary text-white hover:bg-primary/90';
    return this.uploadingId() === this.uploadKey(item) ? `${base} opacity-60 pointer-events-none` : base;
  }

  /** Luz: id de servicio de EE. Gas: id de contrato de Quixotic. null = no admite subir. */
  uploadKey(item: TramitacionItem): string | null {
    if (item.idServicio != null) return `ee:${item.idServicio}`;
    return item.idContratoQuixotic ? `gas:${item.idContratoQuixotic}` : null;
  }

  onFileSelected(item: TramitacionItem, event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    const key = this.uploadKey(item);
    if (!file || !key) return;
    if (file.size > 20 * 1024 * 1024) {
      this.notify('error', 'Archivo demasiado grande', 'El archivo supera los 20 MB.');
      return;
    }

    this.uploadingId.set(key);
    const subida = item.idServicio != null
      ? this.tramitacion.subirDocumento(item.idServicio, file)
      : this.tramitacion.subirDocumentoGas(item.idContratoQuixotic!, file);
    subida.subscribe({
      next: () => {
        this.uploadingId.set(null);
        this.notify('success', 'Documento enviado', 'Queda como "Tramitado de nuevo" hasta que Operaciones lo revise.');
        this.changed.emit();
      },
      error: err => {
        this.uploadingId.set(null);
        this.notify('error', 'No se pudo subir', err?.error?.error ?? 'Inténtalo de nuevo.');
      },
    });
  }

  openDocumento(item: TramitacionItem, doc: TramitacionDocumento): void {
    if (!item.registro) return;
    // La pestaña se abre en el clic (si se abre tras la respuesta, Safari y los bloqueadores la impiden).
    const win = window.open('', '_blank');
    this.tramitacion.getDocumentoUrl(item.registro.id, doc.id).subscribe({
      next: url => {
        if (win) win.location.href = url;
        else window.location.href = url;
      },
      error: () => {
        win?.close();
        this.notify('error', 'No disponible', 'No se pudo abrir el documento.');
      },
    });
  }

  // Cerrar pide confirmación: el registro deja de mostrarse como pendiente.
  readonly confirmTarget = signal<{ item: TramitacionItem; resultado: TramitacionCierre } | null>(null);

  pedirCierre(item: TramitacionItem, resultado: TramitacionCierre): void {
    this.confirmTarget.set({ item, resultado });
  }

  cancelarCierre(): void {
    if (!this.closingId()) this.confirmTarget.set(null);
  }

  confirmarCierre(): void {
    const target = this.confirmTarget();
    const registro = target?.item.registro;
    if (!target || !registro) return;
    this.closingId.set(registro.id);
    this.tramitacion.cerrar(registro.id, target.resultado).subscribe({
      next: () => {
        this.closingId.set(null);
        this.confirmTarget.set(null);
        this.notify('success', target.resultado === 'ko' ? 'Cerrado como KO' : 'Cerrado como resuelta',
          target.item.clienteNombre ?? '');
        this.changed.emit();
      },
      error: () => {
        this.closingId.set(null);
        this.notify('error', 'No se pudo cerrar', 'Inténtalo de nuevo.');
      },
    });
  }

  private normalizar(v: string): string {
    return v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }

  private notify(severity: 'success' | 'error', summary: string, detail: string): void {
    this.toast.add({ severity, summary, detail, life: 4500 });
  }
}
