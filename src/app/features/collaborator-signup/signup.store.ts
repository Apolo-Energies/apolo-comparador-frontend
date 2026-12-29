import { Injectable, computed, signal } from '@angular/core';
import type { SignupApi } from './signup-api';
import {
  GeneratedContract, SIGNUP_STEPS, SignResult, SignupBlock, SignupData, SignupInvitation, SignupReview,
  SignupReviewScreen, SignupSession, SignupStart, SignupStep, SignupStepDef, UploadedDocument, emptySignupData,
  signupStepsFor,
} from './signup.models';
import { signupDataFromInvitation, splitFullName } from './invitation/invitation-form-data';

/** 'review': el alta ya se envió y se muestra su revisión (corregir documentos, en revisión, aprobada). */
export type SignupView = 'loading' | 'blocked' | 'wizard' | 'review';

/** Estado del asistente de alta y firma (vive mientras la página está abierta). */
@Injectable()
export class SignupStore {
  readonly view        = signal<SignupView>('loading');
  readonly block       = signal<SignupBlock | null>(null);
  /** Invitación con la que se abrió el asistente (fija el email y, si lo trae, el tipo de alta). */
  readonly invitation  = signal<SignupInvitation | null>(null);
  /** La invitación fija si es autónomo o empresa; si no lo trae (o en demo), se elige en el asistente. */
  readonly typeLocked  = computed(() => !!this.invitation()?.personType);
  readonly steps       = signal<SignupStepDef[]>(SIGNUP_STEPS);

  readonly step        = signal<SignupStep>('preview');
  readonly data        = signal<SignupData>(emptySignupData());
  readonly documents   = signal<UploadedDocument[]>([]);
  /** Expediente creado en el backend (contractId + token de firma). */
  readonly session     = signal<SignupSession | null>(null);
  readonly emailVerified = signal(false);
  readonly contract    = signal<GeneratedContract | null>(null);
  readonly consents    = signal<string[]>([]);
  readonly result      = signal<SignResult | null>(null);
  /** Al firmar, el backend dijo que el documento había cambiado: se ha vuelto a cargar para revisarlo. */
  readonly documentChanged = signal(false);
  /** Revisión de la documentación por Apolo (null en demo y en altas anteriores a la revisión). */
  readonly review      = signal<SignupReview | null>(null);
  readonly reviewScreen = signal<SignupReviewScreen | null>(null);

  /** Pasos ya completados (para el indicador de progreso y para poder volver atrás). */
  readonly reached = signal<Set<SignupStep>>(new Set(['preview']));

  private allowsDataCorrection = true;
  private api: SignupApi | null = null;

  readonly stepIndex = computed(() => {
    const steps = this.steps();
    const i = steps.findIndex(s => s.key === this.step());
    return i === -1 ? steps.length : i;
  });

  /**
   * Una vez generado el contrato, los datos quedan bloqueados: cambiarlos exige regenerarlo.
   * Con invitación, en cuanto se crea el expediente (el contrato ya lleva esos datos).
   */
  readonly dataLocked = computed(() =>
    this.contract() !== null || (this.session() !== null && !this.allowsDataCorrection));

  /** El contrato aún no está firmado (p. ej. se pidió la corrección antes de firmar). */
  readonly needsSignature = computed(() => this.session() !== null && this.result() === null);

  /** Carga el contexto inicial con el adaptador y decide la primera pantalla. */
  async init(api: SignupApi): Promise<void> {
    this.api = api;
    this.allowsDataCorrection = api.allowsDataCorrection;
    this.steps.set(signupStepsFor(api.emailPreverified));
    this.view.set('loading');
    this.block.set(null);
    let start: SignupStart;
    try {
      start = await api.start();
    } catch {
      start = { kind: 'blocked', block: 'error' };
    }
    this.apply(start);
  }

  retry(): void {
    if (this.api) void this.init(this.api);
  }

  blockWith(block: SignupBlock): void {
    this.block.set(block);
    this.view.set('blocked');
    window.scrollTo({ top: 0 });
  }

  private apply(start: SignupStart): void {
    if (start.kind === 'blocked') { this.blockWith(start.block); return; }

    const inv = start.invitation;
    this.invitation.set(inv);
    if (inv) {
      this.data.set(signupDataFromInvitation(inv));
      this.emailVerified.set(true); // lo prueba el enlace de la invitación
    }

    if ((start.kind === 'resume' || start.kind === 'review') && start.session) {
      // Se retoma un expediente ya creado: solo quedan la revisión y la firma.
      this.data.update(d => ({ ...d, ...splitFullName(start.signerName || inv?.fullName || '') }));
      this.session.set(start.session);
      this.reached.set(new Set(this.steps().map(s => s.key)));
      if (start.signed) {
        this.result.set(start.signed);
        this.step.set('done');
      } else {
        this.step.set('review');
      }
    }

    if (start.kind === 'review') {
      this.showReview(start.review);
      return;
    }
    this.view.set('wizard');
  }

  /** Muestra la pantalla que toca según el estado de la revisión. */
  showReview(review: SignupReview, screen?: SignupReviewScreen): void {
    this.review.set(review);
    this.reviewScreen.set(screen ?? (
      review.status === 'ChangesRequested' ? 'corrections'
      : review.status === 'Approved' ? 'approved'
      : 'inReview'));
    this.view.set('review');
    window.scrollTo({ top: 0 });
  }

  /** Desde la revisión, vuelve al asistente para revisar y firmar el contrato. */
  continueToSign(): void {
    this.view.set('wizard');
    this.goTo('review');
  }

  /** El documento que se iba a firmar ya no es el vigente: hay que revisarlo y aceptarlo otra vez. */
  restartReview(): void {
    this.contract.set(null);
    this.consents.set([]);
    this.documentChanged.set(true);
    this.reached.update(s => { const n = new Set(s); n.delete('sign'); return n; });
    this.goTo('review');
  }

  goTo(step: SignupStep): void {
    this.reached.update(s => new Set(s).add(step));
    this.step.set(step);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  canVisit(step: SignupStep): boolean {
    if (this.step() === 'done') return false;
    if (this.dataLocked() && (step === 'data' || step === 'documents' || step === 'verify')) return false;
    return this.reached().has(step);
  }

  setDocument(doc: UploadedDocument): void {
    this.documents.update(list => {
      const prev = list.find(d => d.type === doc.type);
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return [...list.filter(d => d.type !== doc.type), doc];
    });
  }

  removeDocument(type: UploadedDocument['type']): void {
    this.documents.update(list => {
      const prev = list.find(d => d.type === type);
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return list.filter(d => d.type !== type);
    });
  }

  dispose(): void {
    this.documents().forEach(d => d.previewUrl && URL.revokeObjectURL(d.previewUrl));
  }
}
