import { inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { SignupApi } from '../signup-api';
import { SignupApiError } from '../signup-errors';
import {
  BlankContract, CorrectionUpload, GeneratedContract, OtpChannel, OtpPurpose, OtpSendResult, OtpVerifyResult, PersonType,
  SignPayload, SignResult, SignupData, SignupReview, SignupSession, SignupStart, UploadedDocument,
} from '../signup.models';
import { OtpRetryLater } from '../components/otp-port';
import { PublicCollaboratorInvitationService } from '../../../core/services/public-collaborator-invitation.service';
import { ContractSigningService } from '../../../core/services/contract-signing.service';
import { InvitationSubmitResponse, PublicInvitation } from '../../../core/models/collaborator-invitation.model';
import { ContractSigningInfo } from '../../../core/models/contract-signing.model';
import { filenameFromContentDisposition, saveBlobResponse, sha256Hex } from '../../../core/helpers/download.utils';
import {
  DOCUMENT_CHANGED_MESSAGE, contractBlockFor, correctionsError, errorBody, httpStatus, invitationBlockFor,
  signingError, submitError,
} from './invitation-errors';
import { buildCorrectionsFormData, buildSubmitFormData, toSignupInvitation, toSignupReview } from './invitation-form-data';
import { clearInvitationSession, loadInvitationSession, saveInvitationSession } from './invitation-session';

/**
 * Adaptador real del asistente: el enlace de invitación prueba la propiedad del email (sin OTP previo);
 * al salir de Documentos se crea el contrato (POST …/submit) y la revisión y la firma usan la
 * API pública de firma propia (contract-signing/{contractId}?token={signToken}).
 * Se crea dentro de la factoría de SIGNUP_API (contexto de inyección).
 */
export class InvitationSignupApi implements SignupApi {
  readonly isDemo = false;
  readonly emailPreverified = true;
  /** El contrato se crea con los datos enviados: corregirlos exige que Apolo lo rehaga. */
  readonly allowsDataCorrection = false;

  private readonly invitations = inject(PublicCollaboratorInvitationService);
  private readonly signing = inject(ContractSigningService);

  constructor(private readonly token: string) {}

  async start(): Promise<SignupStart> {
    let inv: PublicInvitation;
    try {
      inv = await firstValueFrom(this.invitations.get(this.token));
    } catch (e) {
      return { kind: 'blocked', block: invitationBlockFor(e) };
    }
    const invitation = toSignupInvitation(inv);
    // La revisión solo existe con la invitación completada (con corrección pedida vale aunque haya caducado).
    const review = inv.status === 'Revoked' ? null : toSignupReview(inv.review);

    if (!review) {
      switch (inv.status) {
        case 'Revoked': return { kind: 'blocked', block: 'invalidInvitation' };
        case 'Expired': return { kind: 'blocked', block: 'expiredInvitation' };
        case 'Completed': break;
        default:
          clearInvitationSession(this.token);
          return { kind: 'fresh', invitation };
      }
    }

    // Alta aprobada: ya no queda nada que hacer aquí, el acceso llega por email.
    if (review?.status === 'Approved') {
      return { kind: 'review', invitation, review, session: null, signerName: '', signed: null };
    }

    // Completada: se retoma la firma del contrato que se creó con ella (o se muestra la revisión).
    const session = inv.contractId && inv.signToken
      ? { contractId: inv.contractId, signToken: inv.signToken }
      : loadInvitationSession(this.token);
    if (!session) {
      return review ? { kind: 'review', invitation, review, session: null, signerName: '', signed: null }
        : { kind: 'blocked', block: 'completed' };
    }
    saveInvitationSession(this.token, session);

    let info: ContractSigningInfo;
    try {
      info = await firstValueFrom(this.signing.getInfo(session.contractId, session.signToken));
    } catch (e) {
      // Sin datos de la firma aún se pueden subir las correcciones pedidas.
      if (review?.status === 'ChangesRequested') {
        return { kind: 'review', invitation, review, session: null, signerName: '', signed: null };
      }
      return { kind: 'blocked', block: contractBlockFor(e) };
    }

    switch (info.status) {
      case 'Expired':   return { kind: 'blocked', block: 'contractExpired' };
      case 'Cancelled': return { kind: 'blocked', block: 'contractCancelled' };
    }
    const signed: SignResult | null = info.status === 'Signed'
      ? { signedAt: info.signedAt ?? '', reference: info.reference ?? '', signedPdfUrl: null, evidenceUrl: null }
      : null;

    // Corrección pedida → pantalla de correcciones; en revisión y ya firmado → "tu alta está en revisión".
    // En revisión sin firmar (o alta anterior a la revisión) → se sigue con la revisión y firma del contrato.
    if (review && (review.status === 'ChangesRequested' || signed)) {
      return { kind: 'review', invitation, review, session, signerName: info.signerName, signed };
    }
    return { kind: 'resume', invitation, session, signerName: info.signerName, signed };
  }

  async uploadCorrections(files: CorrectionUpload[]): Promise<SignupReview> {
    try {
      const res = await firstValueFrom(this.invitations.uploadCorrections(this.token, buildCorrectionsFormData(files)));
      return toSignupReview(res?.review) ?? { status: 'Pending', message: null, rejectedDocuments: [] };
    } catch (e) {
      throw correctionsError(e);
    }
  }

  async blankContract(personType: PersonType): Promise<BlankContract> {
    try {
      const res = await firstValueFrom(this.invitations.blankContract(this.token, personType));
      if (!res.body) throw new Error('Respuesta vacía');
      return {
        pdf: res.body,
        fileName: filenameFromContentDisposition(res.headers.get('content-disposition')) ?? 'contrato-colaborador-borrador.pdf',
      };
    } catch (e) {
      const status = httpStatus(e);
      if (status === 404 || status === 410) throw new SignupApiError('invitationGone', 'Tu invitación ya no es válida.');
      if (status === 429) throw new SignupApiError('rateLimited', 'Demasiados intentos. Espera unos minutos y vuelve a probar.');
      if (status === 0) throw new SignupApiError('network', 'Sin conexión. Revisa tu red e inténtalo de nuevo.');
      throw new SignupApiError('unknown', 'No hemos podido cargar el contrato. Inténtalo de nuevo.');
    }
  }

  /** El backend comprueba duplicados al enviar (409 already_collaborator lo filtra ya al invitar). */
  async checkRecipient(): Promise<{ ok: boolean }> {
    return { ok: true };
  }

  async startSession(data: SignupData, documents: UploadedDocument[]): Promise<SignupSession> {
    let res: InvitationSubmitResponse;
    try {
      res = await firstValueFrom(this.invitations.submit(this.token, buildSubmitFormData(data, documents)));
    } catch (e) {
      // 409 idempotente: la invitación ya se completó (p. ej. doble envío) y devuelve el mismo contrato.
      const body = errorBody(e);
      if (httpStatus(e) !== 409 || !body.contractId || !body.signToken) throw submitError(e);
      res = { contractId: body.contractId, signToken: body.signToken };
    }
    const session = { contractId: res.contractId, signToken: res.signToken };
    saveInvitationSession(this.token, session);
    return session;
  }

  async sendOtp(s: SignupSession, _channel: OtpChannel, purpose: OtpPurpose): Promise<OtpSendResult> {
    try {
      return await firstValueFrom(this.signing.sendOtp(s.contractId, s.signToken, purpose));
    } catch (e) {
      if (httpStatus(e) === 429) {
        const sec = Number(errorBody(e).retryAfterSec);
        throw new OtpRetryLater(Number.isFinite(sec) && sec > 0 ? sec : 30);
      }
      throw signingError(e);
    }
  }

  async verifyOtp(s: SignupSession, _channel: OtpChannel, purpose: OtpPurpose, code: string): Promise<OtpVerifyResult> {
    try {
      return await firstValueFrom(this.signing.verifyOtp(s.contractId, s.signToken, purpose, code));
    } catch (e) {
      // Código incorrecto con 4xx: el cuerpo trae igualmente { attemptsLeft }.
      const left = errorBody(e).attemptsLeft;
      if (typeof left === 'number') return { ok: false, attemptsLeft: left };
      throw signingError(e);
    }
  }

  async generateContract(s: SignupSession): Promise<GeneratedContract> {
    try {
      const res = await firstValueFrom(this.signing.getDocument(s.contractId, s.signToken));
      const pdf = res.body;
      if (!pdf || pdf.size === 0) throw new SignupApiError('unknown', 'El contrato ha llegado vacío. Inténtalo de nuevo.');
      const sha256 = await sha256Hex(pdf);
      const serverSha = res.headers.get('X-Document-Sha256')?.trim().toLowerCase() || null;
      // Si la huella declarada no es la de los bytes recibidos, el documento no es fiable: no se deja firmar.
      if (serverSha && serverSha !== sha256) throw new SignupApiError('documentChanged', DOCUMENT_CHANGED_MESSAGE);
      return { pdf, sha256, generatedAt: new Date().toISOString() };
    } catch (e) {
      throw e instanceof SignupApiError ? e : signingError(e);
    }
  }

  async sign(s: SignupSession, payload: SignPayload): Promise<SignResult> {
    try {
      const r = await firstValueFrom(this.signing.sign(s.contractId, s.signToken, payload));
      return { signedAt: r.signedAt, reference: r.reference, signedPdfUrl: null, evidenceUrl: null };
    } catch (e) {
      const err = signingError(e);
      if (err.code === 'notPending') {
        // ¿Ya estaba firmado (p. ej. doble clic o firmado en otra pestaña)? Entonces es un éxito.
        const info = await firstValueFrom(this.signing.getInfo(s.contractId, s.signToken)).catch(() => null);
        if (info?.status === 'Signed') {
          return { signedAt: info.signedAt ?? new Date().toISOString(), reference: info.reference ?? '', signedPdfUrl: null, evidenceUrl: null };
        }
      }
      throw err;
    }
  }

  async download(s: SignupSession, kind: 'signed' | 'evidence', reference: string | null): Promise<void> {
    const ref = reference || s.contractId;
    try {
      const res = await firstValueFrom(kind === 'signed'
        ? this.signing.getSignedDocument(s.contractId, s.signToken)
        : this.signing.getEvidenceDocument(s.contractId, s.signToken));
      saveBlobResponse(res, kind === 'signed' ? `contrato-firmado-${ref}.pdf` : `certificado-evidencias-${ref}.pdf`);
    } catch (e) {
      throw signingError(e);
    }
  }
}
