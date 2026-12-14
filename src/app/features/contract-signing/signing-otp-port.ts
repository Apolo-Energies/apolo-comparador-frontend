import { Provider, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ContractSigningService } from '../../core/services/contract-signing.service';
import { OTP_PORT, OtpPort, OtpRetryLater } from '../collaborator-signup/components/otp-port';
import { OtpVerifyResult } from '../collaborator-signup/signup.models';
import { ContractSigningStore } from './contract-signing.store';

/** Conecta el panel OTP con la API pública de firma (contractId + token del enlace). */
export function provideSigningOtpPort(): Provider {
  return {
    provide: OTP_PORT,
    useFactory: (): OtpPort => {
      const api = inject(ContractSigningService);
      const store = inject(ContractSigningStore);
      return {
        async send(_channel, purpose) {
          try {
            return await firstValueFrom(api.sendOtp(store.contractId(), store.token(), purpose));
          } catch (e) {
            const err = e as HttpErrorResponse;
            if (err?.status === 429) {
              const sec = Number((err.error as { retryAfterSec?: number } | null)?.retryAfterSec);
              throw new OtpRetryLater(Number.isFinite(sec) && sec > 0 ? sec : 30);
            }
            throw e;
          }
        },
        async verify(_channel, purpose, code) {
          try {
            return await firstValueFrom(api.verifyOtp(store.contractId(), store.token(), purpose, code));
          } catch (e) {
            // Si el backend responde el código incorrecto con un 4xx, el cuerpo trae igualmente { ok, attemptsLeft }.
            const body = (e as HttpErrorResponse)?.error as Partial<OtpVerifyResult> | null;
            if (body && typeof body.attemptsLeft === 'number') return { ok: false, attemptsLeft: body.attemptsLeft };
            throw e;
          }
        },
      };
    },
  };
}
