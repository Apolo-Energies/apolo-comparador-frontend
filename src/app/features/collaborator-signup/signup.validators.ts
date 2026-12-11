import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

const DNI_LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';

/** DNI (8 dígitos + letra) o NIE (X/Y/Z + 7 dígitos + letra) con letra de control. */
export function isValidDniNie(raw: string): boolean {
  const v = (raw ?? '').toUpperCase().replace(/[\s-]/g, '');
  const m = /^([XYZ]?)(\d{7,8})([A-Z])$/.exec(v);
  if (!m) return false;
  const [, prefix, digits, letter] = m;
  if (prefix ? digits.length !== 7 : digits.length !== 8) return false;
  const nieDigit: Record<string, string> = { X: '0', Y: '1', Z: '2' };
  const n = Number((prefix ? nieDigit[prefix] : '') + digits);
  return DNI_LETTERS[n % 23] === letter;
}

/** CIF español: letra + 7 dígitos + control (dígito o letra). */
export function isValidCif(raw: string): boolean {
  const v = (raw ?? '').toUpperCase().replace(/[\s-]/g, '');
  const m = /^([ABCDEFGHJNPQRSUVW])(\d{7})([0-9A-J])$/.exec(v);
  if (!m) return false;
  const [, letter, digits, control] = m;
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    const d = Number(digits[i]);
    if (i % 2 === 0) { const x = d * 2; sum += Math.floor(x / 10) + (x % 10); }
    else sum += d;
  }
  const c = (10 - (sum % 10)) % 10;
  const controlLetter = 'JABCDEFGHI'[c];
  if ('PQRSNW'.includes(letter)) return control === controlLetter;
  if ('ABEH'.includes(letter)) return control === String(c);
  return control === String(c) || control === controlLetter;
}

/** IBAN (cualquier país) con verificación mod 97. */
export function isValidIban(raw: string): boolean {
  const v = (raw ?? '').toUpperCase().replace(/\s/g, '');
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(v)) return false;
  if (v.startsWith('ES') && v.length !== 24) return false;
  const rearranged = v.slice(4) + v.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const code = ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const digit of code) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

export function formatIban(raw: string): string {
  return (raw ?? '').toUpperCase().replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim();
}

/** Móvil español: 9 dígitos empezando por 6 o 7. */
export function isValidSpanishMobile(raw: string): boolean {
  return /^[67]\d{8}$/.test((raw ?? '').replace(/[\s-]/g, '').replace(/^\+?34/, ''));
}

export const dniNieValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null =>
  !c.value || isValidDniNie(c.value) ? null : { dni: true };

export const cifValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null =>
  !c.value || isValidCif(c.value) ? null : { cif: true };

export const ibanValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null =>
  !c.value || isValidIban(c.value) ? null : { iban: true };

export const mobileValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null =>
  !c.value || isValidSpanishMobile(c.value) ? null : { mobile: true };

export const postalCodeValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null =>
  !c.value || /^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(c.value) ? null : { postalCode: true };

export function maskEmail(email: string): string {
  const [user, domain] = (email ?? '').split('@');
  if (!domain) return email;
  return `${user.slice(0, 1)}${'•'.repeat(Math.max(2, Math.min(6, user.length - 1)))}@${domain}`;
}

export function formatPhone(phone: string): string {
  const d = (phone ?? '').replace(/\D/g, '');
  return d.length === 9 ? `+34 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : phone;
}
