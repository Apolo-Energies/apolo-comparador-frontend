import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { InvoiceMissingField, InvoicePrefill } from '../../../../../../core/models/invoice-prefill.model';
import { ContractService } from '../../../../../../core/services/contract.service';

const MAX_MB = 20;
const ALLOWED = /\.(pdf|jpe?g|png|webp)$/i;
const LABELS: Record<InvoiceMissingField, string> = {
  holder: 'titular', taxId: 'NIF/CIF', cups: 'CUPS', address: 'dirección', tariff: 'tarifa', powers: 'potencias',
};

@Component({
  selector: 'app-fd-invoice-upload',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './invoice-upload.html',
  styleUrl: './invoice-upload.css',
  host: { class: 'block' },
})
export class InvoiceUploadComponent {
  private readonly contractService = inject(ContractService);
  private readonly destroyRef      = inject(DestroyRef);

  readonly energy    = input<'luz' | 'gas'>('luz');
  readonly result    = input<InvoicePrefill | null>(null);
  readonly fileName  = input('');
  readonly note      = input('');
  readonly prefilled = output<{ invoice: InvoicePrefill; file: File }>();

  readonly reading  = signal(false);
  readonly error    = signal<string | null>(null);
  readonly missing  = computed(() => (this.result()?.missingFields ?? []).map(f => LABELS[f]).join(', '));

  onFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.read(file);
  }

  read(file: File): void {
    if (this.reading()) return;
    this.error.set(null);
    if (!ALLOWED.test(file.name)) { this.error.set('Sube la factura en PDF, JPG, PNG o WEBP.'); return; }
    if (file.size > MAX_MB * 1024 * 1024) { this.error.set(`La factura no puede pasar de ${MAX_MB} MB.`); return; }

    this.reading.set(true);
    this.contractService.readInvoice(file).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: invoice => {
        this.reading.set(false);
        if (invoice.isGas !== (this.energy() === 'gas')) {
          const other = invoice.isGas ? 'gas' : 'luz';
          this.error.set(`Esta factura es de ${other}. Elige ${invoice.isGas ? 'Gas' : 'Luz'} en el menú para dar de alta ese suministro.`);
          return;
        }
        this.prefilled.emit({ invoice, file });
      },
      error: (e: HttpErrorResponse) => {
        this.reading.set(false);
        const detail = e.status === 400 ? e.error?.error : null;
        this.error.set(detail ?? 'No hemos podido leer la factura. Rellena los datos a mano.');
      },
    });
  }
}
