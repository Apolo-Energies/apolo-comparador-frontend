import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AlertService } from '@apolo-energies/ui';
import { AlertComponent } from '@apolo-energies/ui';
import { FastDischargeStore } from '../../store/fast-discharge.store';
import { DocumentKey, DocumentState } from '../../models/person.model';
import { FormDocumentComponent } from './forms/form-document';

@Component({
  selector: 'app-fd-documents',
  imports: [AlertComponent, FormDocumentComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './documents.html',
  styleUrl: '../../alta-bloques.css',
})
export class DocumentsPage {
  private readonly router = inject(Router);
  private readonly store = inject(FastDischargeStore);
  private readonly alertService = inject(AlertService);

  readonly loading = signal(false);
  readonly documents = signal<DocumentState>({});

  readonly isCompany = computed(() => this.store.person()?.type === 'Company');

  readonly requiredCount = computed(() => {
    const base = 5;
    const extra = this.isCompany() ? 1 : 0;
    return base + extra + 1; // +1 for CIE (ALTA_NUEVA default)
  });

  readonly progress = computed(() => {
    const docs = this.documents();
    const uploaded = Object.keys(docs).filter(k => !!docs[k as DocumentKey]).length;
    return this.requiredCount()
      ? Math.round((uploaded / this.requiredCount()) * 100)
      : 0;
  });

  constructor() {
    // Restore previously uploaded files from the store when navigating back
    const saved = this.store.documents();
    if (Object.keys(saved).length) this.documents.set({ ...saved });

    effect(() => {
      if (!this.store.person()) {
        this.router.navigate(['/dashboard/fast-discharge']);
      }
    });
  }

  onBack(): void {
    this.store.setDocuments(this.documents());
    this.router.navigate(['/dashboard/fast-discharge/select-product']);
  }

  onFileSelect(event: { key: DocumentKey; file: File }): void {
    this.documents.update(prev => ({ ...prev, [event.key]: event.file }));
  }

  onSubmit(): void {
    const docs = this.documents();
    const requiredKeys: DocumentKey[] = [
      'dni_front', 'dni_back', 'factura_estudio', 'bank', 'escrituras_poderes', 'cie',
      ...(this.isCompany() ? ['cif_file' as DocumentKey] : []),
    ];

    const missing = requiredKeys.filter(k => !docs[k]);
    if (missing.length) {
      this.alertService.show('Faltan documentos obligatorios', 'error');
      return;
    }

    this.loading.set(true);
    this.store.setDocuments(docs);
    this.loading.set(false);
    this.router.navigate(['/dashboard/fast-discharge/review']);
  }
}
