import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, input, signal } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, combineLatest, of, switchMap, tap } from 'rxjs';
import { AlertComponent, AlertService, DialogComponent } from '@apolo-energies/ui';
import { CollaboratorReviewsService } from '../../../../../core/services/collaborator-reviews.service';
import { CollaboratorContractsService } from '../../../../../core/services/collaborator-contracts.service';
import { ReviewDetail, ReviewDocument } from '../../../../../core/models/collaborator-review.model';
import { saveBlobResponse } from '../../../../../core/helpers/download.utils';
import {
  documentStatusMeta, personTypeLabel, reviewErrorBody, reviewErrorMessage, reviewStatusMeta,
} from '../collaborator-reviews.helpers';
import { ReviewDocumentPreview } from '../review-document-preview/review-document-preview';
import { ReviewPromptDialog } from '../review-prompt-dialog/review-prompt-dialog';

/**
 * Revisión de un alta: el Master valida (✓) o rechaza con motivo cada documento, pide al colaborador
 * que corrija los rechazados (email con enlace) y, con todo validado y el contrato firmado, aprueba el alta.
 */
@Component({
  selector: 'app-collaborator-review-detail-page',
  standalone: true,
  imports: [DatePipe, RouterLink, AlertComponent, DialogComponent, ReviewDocumentPreview, ReviewPromptDialog],
  templateUrl: './collaborator-review-detail-page.html',
  styleUrls: ['../noche-legado.css', '../noche-legado-pg.css', './collaborator-review-detail-page.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollaboratorReviewDetailPage {
  /** Parámetro de ruta :contractId (withComponentInputBinding). */
  readonly contractId = input.required<string>();

  private readonly api = inject(CollaboratorReviewsService);
  private readonly contracts = inject(CollaboratorContractsService);
  private readonly alert = inject(AlertService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);
  protected readonly loadError = signal(false);
  protected readonly detail = signal<ReviewDetail | null>(null);

  protected readonly readOnly = computed(() => this.detail()?.reviewStatus === 'Approved');
  protected readonly documents = computed(() => this.detail()?.documents ?? []);
  protected readonly validatedCount = computed(() => this.documents().filter(d => d.status === 'Validated').length);
  protected readonly rejectedCount = computed(() => this.documents().filter(d => d.status === 'Rejected').length);

  private readonly selectedId = signal<string | null>(null);
  protected readonly selected = computed<ReviewDocument | null>(() => {
    const docs = this.documents();
    return docs.find(d => d.id === this.selectedId()) ?? docs[0] ?? null;
  });

  /** Documento con una acción en curso (validar / quitar validación / deshacer rechazo). */
  protected readonly busyDoc = signal<string | null>(null);
  protected readonly downloadingSigned = signal(false);

  protected readonly rejectTarget = signal<ReviewDocument | null>(null);
  protected readonly rejectBusy = signal(false);
  protected readonly rejectError = signal<string | null>(null);

  protected readonly changesOpen = signal(false);
  protected readonly changesBusy = signal(false);
  protected readonly changesError = signal<string | null>(null);

  protected readonly approveOpen = signal(false);
  protected readonly approving = signal(false);
  protected readonly approveError = signal<string | null>(null);
  protected readonly approveBlockers = signal<string[]>([]);

  private readonly reload$ = signal(0);

  protected readonly statusMeta = reviewStatusMeta;
  protected readonly docMeta = documentStatusMeta;
  protected readonly personTypeLabel = personTypeLabel;

  constructor() {
    if (!this.isBrowser) return;
    combineLatest([toObservable(this.contractId), toObservable(this.reload$)]).pipe(
      tap(() => { this.loading.set(true); this.loadError.set(false); this.notFound.set(false); }),
      switchMap(([id]) => this.api.get(id).pipe(catchError((e: HttpErrorResponse) => {
        if (e?.status === 404) this.notFound.set(true); else this.loadError.set(true);
        return of(null);
      }))),
      takeUntilDestroyed(),
    ).subscribe(res => {
      this.loading.set(false);
      if (res) this.detail.set(res);
    });
  }

  protected reload(): void {
    this.reload$.update(n => n + 1);
  }

  protected select(doc: ReviewDocument): void {
    this.selectedId.set(doc.id);
  }

  // ── Documentos ────────────────────────────────────────────────────────────

  /** El "tick": valida el documento o, si ya lo estaba, lo devuelve a "sin revisar". */
  protected toggleValidated(doc: ReviewDocument): void {
    if (this.readOnly() || this.busyDoc()) return;
    const id = this.contractId();
    this.runDocAction(doc, doc.status === 'Validated' ? this.api.reset(id, doc.id) : this.api.validate(id, doc.id));
  }

  protected undoReject(doc: ReviewDocument): void {
    if (this.readOnly() || this.busyDoc()) return;
    this.runDocAction(doc, this.api.reset(this.contractId(), doc.id));
  }

  private runDocAction(doc: ReviewDocument, req$: Observable<ReviewDetail>): void {
    this.busyDoc.set(doc.id);
    req$.subscribe({
      next: res => { this.busyDoc.set(null); this.detail.set(res); },
      error: err => {
        this.busyDoc.set(null);
        this.alert.show(reviewErrorMessage(err, 'No se pudo actualizar el documento'), 'error');
        if (reviewErrorBody(err).code === 'already_approved') this.reload();
      },
    });
  }

  protected askReject(doc: ReviewDocument): void {
    if (this.readOnly()) return;
    this.select(doc);
    this.rejectError.set(null);
    this.rejectTarget.set(doc);
  }

  protected closeReject(): void {
    if (!this.rejectBusy()) this.rejectTarget.set(null);
  }

  protected confirmReject(comment: string): void {
    const doc = this.rejectTarget();
    if (!doc || this.rejectBusy()) return;
    this.rejectBusy.set(true);
    this.rejectError.set(null);
    this.api.reject(this.contractId(), doc.id, comment).subscribe({
      next: res => {
        this.rejectBusy.set(false);
        this.rejectTarget.set(null);
        this.detail.set(res);
      },
      error: err => {
        this.rejectBusy.set(false);
        this.rejectError.set(reviewErrorMessage(err, 'No se pudo rechazar el documento.'));
        if (reviewErrorBody(err).code === 'already_approved') this.reload();
      },
    });
  }

  // ── Pedir corrección ──────────────────────────────────────────────────────

  protected openChanges(): void {
    this.changesError.set(null);
    this.changesOpen.set(true);
  }

  protected closeChanges(): void {
    if (!this.changesBusy()) this.changesOpen.set(false);
  }

  protected confirmChanges(message: string): void {
    if (this.changesBusy()) return;
    this.changesBusy.set(true);
    this.changesError.set(null);
    this.api.requestChanges(this.contractId(), message || null).subscribe({
      next: res => {
        this.changesBusy.set(false);
        this.changesOpen.set(false);
        this.detail.set(res);
        this.alert.show(`Hemos enviado a ${res.collaborator.email} el email para corregir la documentación`, 'success', 5000);
      },
      error: err => {
        this.changesBusy.set(false);
        this.changesError.set(reviewErrorMessage(err, 'No se pudo enviar la petición de corrección.'));
      },
    });
  }

  // ── Aprobar ───────────────────────────────────────────────────────────────

  protected openApprove(): void {
    this.approveError.set(null);
    this.approveBlockers.set([]);
    this.approveOpen.set(true);
  }

  protected closeApprove(): void {
    if (!this.approving()) this.approveOpen.set(false);
  }

  protected confirmApprove(): void {
    if (this.approving()) return;
    this.approving.set(true);
    this.approveError.set(null);
    this.approveBlockers.set([]);
    this.api.approve(this.contractId()).subscribe({
      next: res => {
        this.approving.set(false);
        this.approveOpen.set(false);
        this.detail.set(res);
        this.alert.show(`Alta aprobada. ${res.collaborator.fullName || res.collaborator.email} recibirá el email con su acceso.`, 'success', 6000);
      },
      error: err => {
        this.approving.set(false);
        const body = reviewErrorBody(err);
        this.approveError.set(reviewErrorMessage(err, 'No se pudo aprobar el alta. Inténtalo de nuevo.'));
        if (body.code === 'not_ready') {
          this.approveBlockers.set(Array.isArray(body.blockers) ? body.blockers : []);
          this.reload();
        }
        if (body.code === 'already_approved') { this.approveOpen.set(false); this.reload(); }
      },
    });
  }

  // ── Contrato firmado ──────────────────────────────────────────────────────

  protected downloadSigned(): void {
    const d = this.detail();
    if (!d || this.downloadingSigned()) return;
    this.downloadingSigned.set(true);
    const ref = d.signatureReference || d.contractId;
    this.contracts.downloadSigned(d.contractId).subscribe({
      next: res => { this.downloadingSigned.set(false); saveBlobResponse(res, `contrato-firmado-${ref}.pdf`); },
      error: err => {
        this.downloadingSigned.set(false);
        this.alert.show(err?.status === 404 ? 'El contrato firmado no está disponible' : 'No se pudo descargar el contrato firmado', 'error');
      },
    });
  }

  protected address(d: ReviewDetail): string {
    const c = d.collaborator;
    const place = [c.postalCode, c.city].filter(s => s?.trim()).join(' ');
    return [c.legalAddress, place].filter(s => s?.trim()).join(', ') || '—';
  }
}
