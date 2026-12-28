import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { PersonType, SignupData } from '../../signup.models';
import { SignupStore } from '../../signup.store';
import { SIGNUP_API } from '../../signup-api';
import {
  cifValidator, composePhone, dniNieValidator, formatIban, ibanValidator, phoneByCountryValidator, postalCodeValidator,
} from '../../signup.validators';
import { PHONE_COUNTRIES, splitPhone } from '../../../../core/helpers/phone-countries';

const ERRORS: Record<string, string> = {
  required:   'Este campo es obligatorio.',
  email:      'Introduce un email válido.',
  dni:        'El DNI/NIE no es válido. Revisa los números y la letra.',
  cif:        'El CIF no es válido.',
  iban:       'El IBAN no es válido. Revisa que esté completo.',
  mobile:     'Introduce un móvil español de 9 dígitos (empieza por 6 o 7).',
  phoneIntl:  'Introduce el número sin el prefijo del país (entre 6 y 14 dígitos).',
  postalCode: 'Código postal no válido.',
  requiredTrue: 'Debes aceptarlo para continuar.',
};

@Component({
  selector: 'app-step-data',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, NgTemplateOutlet],
  templateUrl: './step-data.html',
})
export class StepData {
  private readonly store = inject(SignupStore);
  private readonly api = inject(SIGNUP_API);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly submitted = signal(false);
  protected readonly checking = signal(false);
  protected readonly serverError = signal<string | null>(null);
  protected readonly showPrivacy = signal(false);

  private address() {
    return this.fb.group({
      street:     ['', Validators.required],
      number:     ['', Validators.required],
      postalCode: ['', [Validators.required, postalCodeValidator]],
      city:       ['', Validators.required],
    });
  }

  protected readonly form = this.fb.group({
    personType:     this.fb.control<PersonType>('Individual'),
    companyName:    [''],
    cif:            [''],
    firstName:      ['', Validators.required],
    lastName:       ['', Validators.required],
    secondLastName: [''],
    dni:            ['', [Validators.required, dniNieValidator]],
    email:          ['', [Validators.required, Validators.email]],
    phoneCountry:   ['+34'],
    phone:          ['', [Validators.required, phoneByCountryValidator]],
    legal:          this.address(),
    notificationSameAsLegal: [true],
    notification:   this.address(),
    iban:           ['', [Validators.required, ibanValidator]],
    privacyAccepted: [false, Validators.requiredTrue],
  });

  /** Con invitación, el email (ya verificado por el enlace) viene fijado; el tipo de alta, solo si lo trae. */
  protected readonly invitation = this.store.invitation;
  protected readonly typeLocked = this.store.typeLocked;
  protected readonly phoneCountries = PHONE_COUNTRIES;
  protected readonly phoneCode = signal('+34');

  constructor() {
    const d = this.store.data();
    const phone = splitPhone(d.phone);
    this.form.patchValue({ ...d, iban: formatIban(d.iban), phoneCountry: phone.code, phone: phone.local });
    this.phoneCode.set(phone.code);
    // El móvil se valida según el prefijo: al cambiar de país se vuelve a comprobar.
    this.form.controls.phoneCountry.valueChanges.subscribe(code => {
      this.phoneCode.set(code);
      this.form.controls.phone.updateValueAndValidity();
    });
    this.applyPersonType(d.personType);
    this.applyNotification(d.notificationSameAsLegal);
    this.form.controls.personType.valueChanges.subscribe(t => this.applyPersonType(t));
    this.form.controls.notificationSameAsLegal.valueChanges.subscribe(same => this.applyNotification(same));
  }

  protected get isCompany(): boolean {
    return this.form.controls.personType.value === 'Company';
  }

  protected setType(t: PersonType): void {
    if (this.typeLocked()) return;
    this.form.controls.personType.setValue(t);
  }

  private applyPersonType(t: PersonType): void {
    const { companyName, cif } = this.form.controls;
    if (t === 'Company') {
      companyName.setValidators(Validators.required);
      cif.setValidators([Validators.required, cifValidator]);
    } else {
      companyName.clearValidators();
      cif.clearValidators();
    }
    companyName.updateValueAndValidity({ emitEvent: false });
    cif.updateValueAndValidity({ emitEvent: false });
  }

  private applyNotification(same: boolean): void {
    const g = this.form.controls.notification;
    if (same) g.disable({ emitEvent: false }); else g.enable({ emitEvent: false });
  }

  protected onIbanInput(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const formatted = formatIban(input.value);
    this.form.controls.iban.setValue(formatted, { emitEvent: false });
    input.value = formatted;
  }

  protected err(path: string): string | null {
    const c: AbstractControl | null = this.form.get(path);
    if (!c || c.valid || c.disabled || !(c.touched || this.submitted())) return null;
    if (path === 'privacyAccepted') return ERRORS['requiredTrue'];
    const key = Object.keys(c.errors ?? {})[0];
    return ERRORS[key] ?? 'Valor no válido.';
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.serverError.set(null);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      setTimeout(() => {
        const el = document.querySelector<HTMLElement>('.su-invalid, [aria-invalid="true"]');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el?.focus({ preventScroll: true });
      });
      return;
    }

    const v = this.form.getRawValue();
    const inv = this.invitation();
    const { phoneCountry, ...rest } = v;
    const data: SignupData = {
      ...rest,
      personType: inv?.personType ?? v.personType,
      dni: v.dni.toUpperCase().replace(/[\s-]/g, ''),
      cif: v.cif.toUpperCase().replace(/[\s-]/g, ''),
      email: inv?.email ?? v.email.trim().toLowerCase(),
      phone: composePhone(phoneCountry, v.phone),
      iban: v.iban.replace(/\s/g, ''),
      notification: v.notificationSameAsLegal ? { ...v.legal } : v.notification,
    };

    this.checking.set(true);
    try {
      const res = await this.api.checkRecipient(data);
      if (!res.ok) { this.serverError.set(res.message ?? 'Ya existe un colaborador con estos datos.'); return; }
      const prev = this.store.data();
      if (!inv && prev.email !== data.email) this.store.emailVerified.set(false);
      this.store.data.set(data);
      this.store.goTo('documents');
    } catch {
      this.serverError.set('No hemos podido comprobar tus datos. Inténtalo de nuevo en unos segundos.');
    } finally {
      this.checking.set(false);
    }
  }
}
