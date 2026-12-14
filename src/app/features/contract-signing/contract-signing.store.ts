import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ContractSigningService } from '../../core/services/contract-signing.service';
import {
  ContractSigningInfo, SignContractRequest, SignContractResponse, SigningDocument,
} from '../../core/models/contract-signing.model';
import { saveBlobResponse, sha256Hex } from '../../core/helpers/download.utils';

export type SigningView = 'loading' | 'blocked' | 'review' | 'sign' | 'done';

/** Pantallas que impiden firmar (enlace no válido, caducado…). */
export type SigningBlock = 'invalid' | 'notFound' | 'expired' | 'cancelled' | 'error';

/** Resultado de un intento de firma que la vista tiene que tratar. */
export type SignOutcome = 'ok' | 'documentChanged' | 'badCode' | 'error';

/** Estado de la página pública de firma de un contrato (vive mientras la página está abierta). */
@Injectable()
export class ContractSigningStore {
  private readonly api = inject(ContractSigningService);

  readonly contractId = signal('');
  readonly token      = signal('');

  readonly view     = signal<SigningView>('loading');
  readonly block    = signal<SigningBlock | null>(null);
  readonly info     = signal<ContractSigningInfo | null>(null);

  readonly document     = signal<SigningDocument | null>(null);
  readonly docLoading   = signal(false);
  readonly docError     = signal<string | null>(null);
  /** La huella calculada en el navegador no coincide con la del servidor: no se puede firmar. */
  readonly integrityError = signal(false);
  /** Tras un 409 al firmar: el documento cambió y se ha vuelto a cargar. */
  readonly documentChanged = signal(false);

  readonly consents = signal<string[]>([]);
  readonly readToEnd = signal(false);
  readonly result   = signal<SignContractResponse | null>(null);
  readonly downloading = signal<'signed' | 'evidence' | null>(null);
  readonly downloadError = signal<string | null>(null);

  readonly displayName = computed(() => {
    const i = this.info();
    if (!i) return '';
    return i.personType === 'Company' && i.companyName ? i.companyName : i.signerName;
  });

  async init(contractId: string, token: string): Promise<void> {
    this.contractId.set(contractId);
    this.token.set(token);
    if (!contractId || !token) { this.blockWith('invalid'); return; }
    await this.loadInfo();
  }

  /** Carga (o recarga) el estado del contrato y decide qué pantalla mostrar. */
  async loadInfo(): Promise<void> {
    this.view.set('loading');
    this.block.set(null);
    try {
      const info = await firstValueFrom(this.api.getInfo(this.contractId(), this.token()));
      this.info.set(info);
      switch (info.status) {
        case 'Signed':    this.view.set('done'); break;
        case 'Expired':   this.blockWith('expired'); break;
        case 'Cancelled': this.blockWith('cancelled'); break;
        default:
          this.view.set('review');
          if (!this.document()) void this.loadDocument();
      }
    } catch (e) {
      this.blockWith(this.blockFor(e));
    }
  }

  async loadDocument(): Promise<void> {
    this.docLoading.set(true);
    this.docError.set(null);
    this.integrityError.set(false);
    try {
      const res = await firstValueFrom(this.api.getDocument(this.contractId(), this.token()));
      const pdf = res.body;
      if (!pdf || pdf.size === 0) throw new Error('Documento vacío');
      const sha256 = await sha256Hex(pdf);
      const serverSha256 = res.headers.get('X-Document-Sha256')?.trim().toLowerCase() || null;
      this.document.set({ pdf, sha256, serverSha256, receivedAt: new Date().toISOString() });
      // Si el servidor declara una huella distinta de la de los bytes recibidos, el documento
      // se ha alterado por el camino (o ha cambiado): no se deja firmar.
      if (serverSha256 && serverSha256 !== sha256) this.integrityError.set(true);
    } catch (e) {
      const status = (e as HttpErrorResponse)?.status;
      if (status === 403 || status === 404) { this.blockWith(this.blockFor(e)); return; }
      this.docError.set('No hemos podido cargar el contrato. Comprueba tu conexión e inténtalo de nuevo.');
    } finally {
      this.docLoading.set(false);
    }
  }

  goTo(view: 'review' | 'sign'): void {
    this.view.set(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async sign(body: Omit<SignContractRequest, 'documentSha256' | 'consents'>): Promise<SignOutcome> {
    const doc = this.document();
    if (!doc || this.integrityError()) return 'error';
    try {
      const result = await firstValueFrom(this.api.sign(this.contractId(), this.token(), {
        ...body,
        documentSha256: doc.sha256,
        consents: this.consents(),
      }));
      this.result.set(result);
      this.info.update(i => i ? { ...i, status: 'Signed', signedAt: result.signedAt, reference: result.reference } : i);
      return 'ok';
    } catch (e) {
      const status = (e as HttpErrorResponse)?.status;
      if (status === 403 || status === 404) { this.blockWith(this.blockFor(e)); return 'error'; }
      if (status === 409) {
        await this.handleDocumentChanged();
        return 'documentChanged';
      }
      if (status === 400 || status === 422) return 'badCode';
      return 'error';
    }
  }

  /** El documento que se firmaba ya no es el vigente: se vuelve a cargar y hay que revisarlo otra vez. */
  private async handleDocumentChanged(): Promise<void> {
    this.document.set(null);
    this.consents.set([]);
    this.readToEnd.set(false);
    this.documentChanged.set(true);
    await this.loadInfo();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async download(kind: 'signed' | 'evidence'): Promise<void> {
    if (this.downloading()) return;
    this.downloading.set(kind);
    this.downloadError.set(null);
    const ref = this.info()?.reference ?? this.result()?.reference ?? this.contractId();
    try {
      const res = await firstValueFrom(kind === 'signed'
        ? this.api.getSignedDocument(this.contractId(), this.token())
        : this.api.getEvidenceDocument(this.contractId(), this.token()));
      saveBlobResponse(res, kind === 'signed' ? `contrato-firmado-${ref}.pdf` : `certificado-evidencias-${ref}.pdf`);
    } catch {
      this.downloadError.set('No hemos podido descargar el documento. Inténtalo de nuevo en unos minutos.');
    } finally {
      this.downloading.set(null);
    }
  }

  private blockWith(block: SigningBlock): void {
    this.block.set(block);
    this.view.set('blocked');
  }

  private blockFor(e: unknown): SigningBlock {
    const status = (e as HttpErrorResponse)?.status;
    if (status === 403 || status === 401) return 'invalid';
    if (status === 404) return 'notFound';
    if (status === 410) return 'expired';
    return 'error';
  }
}
