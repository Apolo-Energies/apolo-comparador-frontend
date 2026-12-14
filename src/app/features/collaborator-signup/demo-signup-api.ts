import type { SignupApi } from './signup-api';
import {
  BlankContract, GeneratedContract, OtpChannel, PersonType, OtpPurpose, OtpSendResult, OtpVerifyResult,
  SignResult, SignupData, SignupSession, SignupStart,
} from './signup.models';
import { maskEmail } from './signup.validators';
import { sha256Hex } from '../../core/helpers/download.utils';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Simula el backend en memoria (no envía nada). Solo se puede usar con `?demo=1`.
 * El código OTP de demostración es siempre 123456.
 */
export class DemoSignupApi implements SignupApi {
  readonly isDemo = true;
  readonly emailPreverified = false;
  readonly allowsDataCorrection = true;
  private static readonly CODE = '123456';
  private data: SignupData | null = null;
  private attempts = new Map<string, number>();

  /** @param enabled `?demo=1` en la URL; sin él el asistente pide una invitación. */
  constructor(private readonly enabled: boolean) {}

  async start(): Promise<SignupStart> {
    return this.enabled ? { kind: 'fresh', invitation: null } : { kind: 'blocked', block: 'noInvitation' };
  }

  async blankContract(personType: PersonType): Promise<BlankContract> {
    const kind = personType === 'Company' ? 'empresa' : 'autonomo';
    const [res] = await Promise.all([fetch(`/demo/contrato-colaborador-${kind}.pdf`), wait(500)]);
    if (!res.ok) throw new Error('No se pudo cargar el contrato de demostración');
    return { pdf: await res.blob(), fileName: `contrato-colaborador-${kind}-borrador.pdf` };
  }

  async checkRecipient(): Promise<{ ok: boolean }> {
    await wait(500);
    return { ok: true };
  }

  async startSession(data: SignupData): Promise<SignupSession> {
    await wait(700);
    this.data = data;
    return { contractId: crypto.randomUUID(), signToken: '' };
  }

  async sendOtp(_session: SignupSession, channel: OtpChannel, purpose: OtpPurpose): Promise<OtpSendResult> {
    await wait(600);
    this.attempts.set(`${channel}:${purpose}`, 5);
    return {
      maskedTarget: maskEmail(this.data?.email ?? ''),
      expiresInSec: 600,
      resendInSec: 30,
      demoCode: DemoSignupApi.CODE,
    };
  }

  async verifyOtp(_session: SignupSession, channel: OtpChannel, purpose: OtpPurpose, code: string): Promise<OtpVerifyResult> {
    await wait(500);
    const key = `${channel}:${purpose}`;
    if (code === DemoSignupApi.CODE) return { ok: true, attemptsLeft: this.attempts.get(key) ?? 5 };
    const left = Math.max(0, (this.attempts.get(key) ?? 5) - 1);
    this.attempts.set(key, left);
    return { ok: false, attemptsLeft: left };
  }

  async generateContract(): Promise<GeneratedContract> {
    const file = this.data?.personType === 'Company'
      ? '/demo/contrato-colaborador-empresa.pdf'
      : '/demo/contrato-colaborador-autonomo.pdf';
    const [res] = await Promise.all([fetch(file), wait(900)]);
    const pdf = await res.blob();
    return { pdf, sha256: await sha256Hex(pdf), generatedAt: new Date().toISOString() };
  }

  async sign(): Promise<SignResult> {
    await wait(1400);
    const ref = 'APL-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    return { signedAt: new Date().toISOString(), reference: ref, signedPdfUrl: null, evidenceUrl: null };
  }
}
