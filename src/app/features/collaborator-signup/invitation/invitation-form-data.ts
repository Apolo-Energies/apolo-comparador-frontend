import { PublicInvitation } from '../../../core/models/collaborator-invitation.model';
import { PublicReview } from '../../../core/models/collaborator-review.model';
import {
  CorrectionUpload, DocumentType, SignupData, SignupInvitation, SignupReview, UploadedDocument, emptySignupData,
} from '../signup.models';

/** Nombre del campo de fichero en el formulario de `contracts/create` (CreateContractFormDto). */
const FILE_FIELDS: Record<DocumentType, string> = {
  DniFront:         'Dni_Front',
  DniBack:          'Dni_Back',
  AeatCertificate:  'Aeat',
  SsCertificate:    'Ss',
  BankStatement:    'Bank',
  CifCertificate:   'Cif_File',
  ConstitutionDeed: 'Constitution_Deed',
};

/**
 * multipart/form-data para POST collaborator-invitations/{token}/submit, con los mismos nombres
 * de campo que `contracts/create`. El email lo pone el backend desde la invitación;
 * ContractType solo se usa si la invitación no fija el tipo de alta.
 */
export function buildSubmitFormData(d: SignupData, documents: UploadedDocument[]): FormData {
  const f = new FormData();
  const set = (key: string, value: string | null | undefined) => {
    const v = (value ?? '').trim();
    if (v) f.append(key, v);
  };
  const isCompany = d.personType === 'Company';
  const notification = d.notificationSameAsLegal ? d.legal : d.notification;

  set('ContractType', isCompany ? 'company' : 'individual');
  set('Name', d.firstName);
  set('LastName', d.lastName);
  set('SecondLastName', d.secondLastName);
  set('Surnames', [d.lastName, d.secondLastName].map(s => s.trim()).filter(Boolean).join(' '));
  set('Dni', d.dni);
  if (isCompany) {
    set('Cif', d.cif);
    set('CompanyName', d.companyName);
  }
  set('Phone', d.phone);
  set('LegalAddress', d.legal.street);
  set('LegalNumber', d.legal.number);
  set('PostalCodeLegal', d.legal.postalCode);
  set('CityLegal', d.legal.city);
  set('NotificationAddress', notification.street);
  set('NotificationNumber', notification.number);
  set('PostalCodeNotification', notification.postalCode);
  set('CityNotification', notification.city);
  set('BankAccount', d.iban);

  for (const doc of documents) {
    if (!isCompany && (doc.type === 'CifCertificate' || doc.type === 'ConstitutionDeed')) continue;
    f.append(FILE_FIELDS[doc.type], doc.file, doc.file.name);
  }
  return f;
}

/**
 * multipart/form-data para POST collaborator-invitations/{token}/documents: solo los documentos
 * rechazados, con el mismo nombre de campo de fichero que `submit` según su tipo.
 */
export function buildCorrectionsFormData(files: CorrectionUpload[]): FormData {
  const f = new FormData();
  for (const { type, file } of files) {
    const field = FILE_FIELDS[type as DocumentType] ?? type;
    f.append(field, file, file.name);
  }
  return f;
}

/** Revisión que devuelve la invitación; null si no aplica (altas anteriores a la revisión) o no es válida. */
export function toSignupReview(r: PublicReview | null | undefined): SignupReview | null {
  if (!r || (r.status !== 'Pending' && r.status !== 'ChangesRequested' && r.status !== 'Approved')) return null;
  return {
    status: r.status,
    message: r.message?.trim() || null,
    rejectedDocuments: (r.rejectedDocuments ?? []).map(d => ({
      type: d.type,
      label: d.label || d.type,
      comment: d.comment?.trim() || null,
    })),
  };
}

export function toSignupInvitation(inv: PublicInvitation): SignupInvitation {
  return {
    fullName:    inv.fullName?.trim() ?? '',
    email:       (inv.email ?? '').trim().toLowerCase(),
    personType:  inv.personType === 'Company' || inv.personType === 'Individual' ? inv.personType : null,
    companyName: inv.companyName?.trim() || null,
    expiresAt:   inv.expiresAt,
  };
}

/**
 * Separa "Nombre Apellido1 Apellido2" para rellenar el formulario (el colaborador puede corregirlo).
 * Con 3 o más palabras, las dos últimas son los apellidos.
 */
export function splitFullName(fullName: string): Pick<SignupData, 'firstName' | 'lastName' | 'secondLastName'> {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: parts[0] ?? '', lastName: '', secondLastName: '' };
  if (parts.length === 2) return { firstName: parts[0], lastName: parts[1], secondLastName: '' };
  return {
    firstName: parts.slice(0, -2).join(' '),
    lastName: parts[parts.length - 2],
    secondLastName: parts[parts.length - 1],
  };
}

/** Datos iniciales del formulario a partir de la invitación (el email queda fijado; el tipo, si lo trae). */
export function signupDataFromInvitation(inv: SignupInvitation): SignupData {
  return {
    ...emptySignupData(),
    ...splitFullName(inv.fullName),
    personType: inv.personType ?? 'Individual',
    email: inv.email,
    companyName: inv.personType === 'Company' ? inv.companyName ?? '' : '',
  };
}
