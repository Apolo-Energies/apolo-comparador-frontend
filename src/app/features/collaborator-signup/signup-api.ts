import { InjectionToken, Provider, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { OTP_PORT, OtpPort } from './components/otp-port';
import { SignupStore } from './signup.store';
import {
  BlankContract, CorrectionUpload, GeneratedContract, PersonType, OtpChannel, OtpPurpose, OtpSendResult, OtpVerifyResult,
  SignPayload, SignResult, SignupData, SignupReview, SignupSession, SignupStart, UploadedDocument,
} from './signup.models';
import { DemoSignupApi } from './demo-signup-api';
import { InvitationSignupApi } from './invitation/invitation-signup-api';
import { environment } from '../../../environments/environment';

/**
 * Contrato entre el asistente de alta y el backend. Dos adaptadores:
 * - {@link InvitationSignupApi}: el real (enlace de invitación + API pública de firma propia).
 * - {@link DemoSignupApi}: en memoria, sin enviar nada (solo con `?demo=1`).
 */
export interface SignupApi {
  readonly isDemo: boolean;
  /** El email ya está verificado (lo prueba el enlace de invitación): se omite el paso de verificación. */
  readonly emailPreverified: boolean;
  /** Tras crear el expediente aún se pueden corregir los datos (regenerando el contrato). */
  readonly allowsDataCorrection: boolean;
  /** Carga el contexto inicial (invitación, expediente ya creado…) y decide por dónde empieza. */
  start(): Promise<SignupStart>;
  /**
   * Contrato vigente en blanco (sin datos ni firmas) para leerlo y descargarlo antes de empezar.
   * Con invitación el tipo lo fija la invitación y `personType` se ignora.
   */
  blankContract(personType: PersonType): Promise<BlankContract>;
  /** Comprueba que no exista ya un colaborador con ese DNI/CIF, email o móvil. */
  checkRecipient(data: SignupData): Promise<{ ok: boolean; message?: string }>;
  /** Crea el expediente de alta (contrato pendiente de firma) con los datos y documentos. */
  startSession(data: SignupData, documents: UploadedDocument[]): Promise<SignupSession>;
  sendOtp(session: SignupSession, channel: OtpChannel, purpose: OtpPurpose): Promise<OtpSendResult>;
  verifyOtp(session: SignupSession, channel: OtpChannel, purpose: OtpPurpose, code: string): Promise<OtpVerifyResult>;
  /** Obtiene el PDF definitivo (congelado) que se va a firmar. */
  generateContract(session: SignupSession): Promise<GeneratedContract>;
  sign(session: SignupSession, payload: SignPayload): Promise<SignResult>;
  /** Descarga el contrato firmado o el certificado de evidencias (no disponible en demo). */
  download?(session: SignupSession, kind: 'signed' | 'evidence', reference: string | null): Promise<void>;
  /**
   * Sube los documentos que sustituyen a los rechazados en la revisión (no disponible en demo).
   * Devuelve la revisión actualizada (de nuevo "en revisión").
   */
  uploadCorrections?(files: CorrectionUpload[]): Promise<SignupReview>;
}

export const SIGNUP_API = new InjectionToken<SignupApi>('SIGNUP_API');

/**
 * Elige el adaptador según la URL: `?invitacion=` → real; si no, el de demostración
 * (que el asistente solo deja usar con `?demo=1`; sin él muestra "necesitas una invitación").
 * El modo demo solo existe en desarrollo: en producción `?demo=1` se ignora y se pide la invitación
 * (y los PDF de muestra de public/demo no se copian al build, ver angular.json).
 */
export function provideSignupApi(): Provider {
  return {
    provide: SIGNUP_API,
    useFactory: (): SignupApi => {
      const q = inject(ActivatedRoute).snapshot.queryParamMap;
      const token = q.get('invitacion')?.trim() ?? '';
      if (token) return new InvitationSignupApi(token);
      return new DemoSignupApi(!environment.production && q.get('demo') === '1');
    },
  };
}

/** Conecta el panel OTP con el expediente de alta en curso. */
export function provideSignupOtpPort(): Provider {
  return {
    provide: OTP_PORT,
    useFactory: (): OtpPort => {
      const api = inject(SIGNUP_API);
      const store = inject(SignupStore);
      const session = (): SignupSession => {
        const s = store.session();
        if (!s) throw new Error('No hay expediente de alta');
        return s;
      };
      return {
        send: async (channel, purpose) => api.sendOtp(session(), channel, purpose),
        verify: async (channel, purpose, code) => api.verifyOtp(session(), channel, purpose, code),
      };
    },
  };
}
