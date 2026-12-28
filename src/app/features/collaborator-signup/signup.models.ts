export type PersonType = 'Individual' | 'Company';

export type SignupStep = 'preview' | 'data' | 'documents' | 'verify' | 'review' | 'sign' | 'done';

export const SIGNUP_STEPS: { key: Exclude<SignupStep, 'done'>; label: string; short: string }[] = [
  // Antes de rellenar nada: el contrato vigente en blanco, para leerlo y descargarlo.
  { key: 'preview',   label: 'Lee el contrato', short: 'Leer' },
  { key: 'data',      label: 'Tus datos',      short: 'Datos' },
  { key: 'documents', label: 'Documentación',  short: 'Docs' },
  { key: 'verify',    label: 'Verificación',   short: 'Verificar' },
  { key: 'review',    label: 'Contrato',       short: 'Contrato' },
  { key: 'sign',      label: 'Firma',          short: 'Firma' },
];

export type SignupStepDef = (typeof SIGNUP_STEPS)[number];

/** Pasos visibles: con invitación el email ya está verificado por el enlace y se omite 'verify'. */
export function signupStepsFor(emailPreverified: boolean): SignupStepDef[] {
  return emailPreverified ? SIGNUP_STEPS.filter(s => s.key !== 'verify') : SIGNUP_STEPS;
}

/** Contrato en blanco del paso inicial y nombre con el que se descarga. */
export interface BlankContract {
  pdf:      Blob;
  fileName: string;
}

/** Expediente de alta creado en el backend: contrato pendiente de firma + token del enlace de firma. */
export interface SignupSession {
  contractId: string;
  signToken:  string;
}

/** Pantallas que impiden usar el asistente. */
export type SignupBlock =
  | 'noInvitation'      // sin ?invitacion= (y sin ?demo=1)
  | 'invalidInvitation' // 404 / revocada
  | 'expiredInvitation' // 410 expired
  | 'contractExpired'   // contrato ya creado, pero caducado
  | 'contractCancelled'
  | 'completed'         // invitación ya usada y sin expediente que retomar
  | 'error';

/** Datos que fija la invitación (el colaborador no puede cambiarlos). */
export interface SignupInvitation {
  fullName:    string;
  email:       string;
  /** null: la invitación no lo fija y lo elige el colaborador (invitaciones creadas desde HubSpot). */
  personType:  PersonType | null;
  companyName: string | null;
  expiresAt:   string;
}

/** Estado de la revisión de la documentación por Apolo (después de enviarla). */
export type SignupReviewStatus = 'Pending' | 'ChangesRequested' | 'Approved';

export interface SignupRejectedDocument {
  /** Tipo del backend (DniFront, AeatCertificate…). */
  type:    string;
  label:   string;
  comment: string | null;
}

export interface SignupReview {
  status:            SignupReviewStatus;
  /** Mensaje opcional de Apolo al pedir la corrección. */
  message:           string | null;
  rejectedDocuments: SignupRejectedDocument[];
}

/** Pantallas de la revisión: corregir documentos, correcciones enviadas, en revisión, aprobada. */
export type SignupReviewScreen = 'corrections' | 'correctionsSent' | 'inReview' | 'approved';

/** Documento que sustituye a uno rechazado. */
export interface CorrectionUpload {
  type: string;
  file: File;
}

/** Cómo arranca el asistente. */
export type SignupStart =
  | { kind: 'fresh'; invitation: SignupInvitation | null }
  | { kind: 'resume'; invitation: SignupInvitation | null; session: SignupSession; signerName: string; signed: SignResult | null }
  /** Alta ya enviada y en revisión (o con correcciones pedidas, o aprobada): se muestra su estado. */
  | {
      kind: 'review'; invitation: SignupInvitation | null; review: SignupReview;
      session: SignupSession | null; signerName: string; signed: SignResult | null;
    }
  | { kind: 'blocked'; block: SignupBlock };

export interface SignupAddress {
  street: string;
  number: string;
  postalCode: string;
  city: string;
}

export interface SignupData {
  personType: PersonType;
  // Persona física (o representante legal si es empresa)
  firstName: string;
  lastName: string;
  secondLastName: string;
  dni: string;
  email: string;
  phone: string;          // España: 9 dígitos sin prefijo; otro país: con su prefijo (+447911123456)
  // Empresa
  companyName: string;
  cif: string;
  // Direcciones
  legal: SignupAddress;
  notificationSameAsLegal: boolean;
  notification: SignupAddress;
  iban: string;
  privacyAccepted: boolean;
}

export type DocumentType =
  | 'DniFront' | 'DniBack' | 'AeatCertificate' | 'SsCertificate'
  | 'BankStatement' | 'CifCertificate' | 'ConstitutionDeed';

export interface DocumentSlot {
  type: DocumentType;
  label: string;
  hint: string;
  required: boolean;
}

export interface UploadedDocument {
  type: DocumentType;
  file: File;
  previewUrl: string | null; // object URL para imágenes
}

export type OtpChannel = 'email';
export type OtpPurpose = 'verify' | 'sign';

export interface OtpSendResult {
  maskedTarget: string;
  expiresInSec: number;
  resendInSec: number;
  /** Solo en modo demostración: el código que se "envió". */
  demoCode?: string;
}

export interface OtpVerifyResult {
  ok: boolean;
  attemptsLeft: number;
}

export interface GeneratedContract {
  pdf: Blob;
  sha256: string;
  generatedAt: string; // ISO
}

export interface SignPayload {
  documentSha256: string;
  signaturePng: string; // data URL
  otpCode: string;
  consents: string[];
  signatureStats: { strokes: number; points: number; durationMs: number };
}

export interface SignResult {
  signedAt: string;    // ISO
  reference: string;   // identificador legible del expediente de firma
  signedPdfUrl: string | null;
  evidenceUrl: string | null;
}

/** Declaraciones que el firmante acepta de forma expresa (se guardan en el registro de evidencias). */
export const SIGNUP_CONSENTS: { id: string; text: string }[] = [
  { id: 'contract_read_accepted', text: 'He leído el contrato completo y acepto sus condiciones.' },
  { id: 'electronic_signature',   text: 'Acepto firmarlo electrónicamente, con la misma validez que mi firma manuscrita.' },
  { id: 'data_truthful',          text: 'Declaro que los datos y la documentación que he aportado son veraces.' },
];

export function documentSlotsFor(type: PersonType): DocumentSlot[] {
  const common: DocumentSlot[] = [
    { type: 'DniFront',        label: 'DNI / NIE (anverso)', hint: type === 'Company' ? 'Del representante legal. Cara delantera, nítida.' : 'Foto nítida o escaneo de la cara delantera.', required: true },
    { type: 'DniBack',         label: 'DNI / NIE (reverso)', hint: type === 'Company' ? 'Del representante legal. Cara trasera, nítida.' : 'Foto nítida o escaneo de la cara trasera.', required: true },
    { type: 'BankStatement',   label: 'Certificado de titularidad bancaria', hint: 'Donde ingresaremos tus comisiones.', required: false },
    { type: 'AeatCertificate', label: 'Certificado de estar al corriente con Hacienda', hint: 'Agencia Tributaria, menos de 3 meses.', required: false },
    { type: 'SsCertificate',   label: 'Certificado de estar al corriente con la Seguridad Social', hint: 'Menos de 3 meses.', required: false },
  ];
  if (type === 'Company') {
    common.push(
      { type: 'CifCertificate',   label: 'Tarjeta CIF', hint: 'Documento de identificación fiscal de la empresa.', required: false },
      { type: 'ConstitutionDeed', label: 'Escritura de constitución / poderes', hint: 'Acredita que puedes firmar en nombre de la empresa.', required: false },
    );
  }
  return common;
}

export function emptySignupData(): SignupData {
  const addr = (): SignupAddress => ({ street: '', number: '', postalCode: '', city: '' });
  return {
    personType: 'Individual',
    firstName: '', lastName: '', secondLastName: '', dni: '', email: '', phone: '',
    companyName: '', cif: '',
    legal: addr(), notificationSameAsLegal: true, notification: addr(),
    iban: '', privacyAccepted: false,
  };
}

export function signerDisplayName(d: SignupData): string {
  return [d.firstName, d.lastName, d.secondLastName].filter(s => s?.trim()).join(' ');
}
