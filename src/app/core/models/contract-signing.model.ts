/** Firma propia de contratos de colaborador (página pública /firmar-contrato/:id?token=). */

export type SigningStatus = 'PendingSignature' | 'Signed' | 'Expired' | 'Cancelled';
export type SigningPersonType = 'Individual' | 'Company';
export type SigningOtpPurpose = 'verify' | 'sign';

export interface ContractSigningInfo {
  contractId:      string;
  signerName:      string;
  companyName:     string | null;
  personType:      SigningPersonType;
  email:           string;
  maskedEmail:     string;
  status:          SigningStatus;
  templateCode:    string;
  templateVersion: string;
  signedAt:        string | null;
  reference:       string | null;
}

/** PDF congelado que se va a firmar, con la huella que declara el servidor. */
export interface SigningDocument {
  pdf:        Blob;
  /** Cabecera X-Document-Sha256 (null si el navegador no la recibe). */
  serverSha256: string | null;
  /** Calculada en el navegador sobre los bytes recibidos. */
  sha256:     string;
  receivedAt: string; // ISO
}

export interface SigningOtpSendResponse {
  maskedTarget: string;
  expiresInSec: number;
  resendInSec:  number;
}

export interface SigningOtpVerifyResponse {
  ok:           boolean;
  attemptsLeft: number;
}

export interface SignContractRequest {
  documentSha256: string;
  signaturePng:   string; // data URL
  otpCode:        string;
  consents:       string[];
  signatureStats: { strokes: number; points: number; durationMs: number };
}

export interface SignContractResponse {
  signedAt:             string;
  reference:            string;
  signedDocumentSha256: string;
}
