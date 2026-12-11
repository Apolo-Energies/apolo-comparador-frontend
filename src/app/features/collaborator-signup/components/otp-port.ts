import { InjectionToken } from '@angular/core';
import { OtpChannel, OtpPurpose, OtpSendResult, OtpVerifyResult } from '../signup.models';

/**
 * Lo que necesita {@link OtpPanel} para enviar y comprobar códigos. Cada página que use
 * el panel lo provee: el asistente de alta (sesión de alta) y la firma pública de
 * contratos (contractId + token).
 */
export interface OtpPort {
  send(channel: OtpChannel, purpose: OtpPurpose): Promise<OtpSendResult>;
  verify(channel: OtpChannel, purpose: OtpPurpose, code: string): Promise<OtpVerifyResult>;
}

export const OTP_PORT = new InjectionToken<OtpPort>('OTP_PORT');

/**
 * Error que puede lanzar `send` cuando ya se envió un código hace muy poco (HTTP 429):
 * el panel no lo trata como fallo, sino que espera a que se pueda reenviar.
 */
export class OtpRetryLater extends Error {
  constructor(readonly retryAfterSec: number) {
    super('OTP resend too soon');
  }
}
