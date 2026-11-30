import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AlertComponent, ButtonComponent, DialogComponent } from '@apolo-energies/ui';

export interface CollaboratorFormValue {
  email:    string;
  name:     string;
  surnames: string;
}

@Component({
  selector: 'app-add-collaborator-modal',
  standalone: true,
  imports: [DialogComponent, ButtonComponent, ReactiveFormsModule, AlertComponent],
  templateUrl: './add-collaborator-modal.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddCollaboratorModalComponent {
  readonly open   = input<boolean>(false);
  readonly saving = input<boolean>(false);

  readonly saveRequested = output<CollaboratorFormValue>();
  readonly cancelled     = output<void>();

  private readonly fb = inject(FormBuilder);

  readonly submitted = signal(false);

  readonly form = this.fb.nonNullable.group({
    email:    ['', [Validators.required, Validators.email]],
    name:     ['', [Validators.required, Validators.maxLength(50)]],
    surnames: ['', [Validators.required, Validators.maxLength(50)]],
  });

  constructor() {
    effect(() => {
      if (!this.open()) {
        this.form.reset();
        this.submitted.set(false);
      }
    });
  }

  hasErr(field: 'email' | 'name' | 'surnames'): boolean {
    const c = this.form.get(field);
    return !!c && c.invalid && (c.touched || this.submitted());
  }

  errMsg(field: 'email' | 'name' | 'surnames'): string {
    const errors = this.form.get(field)?.errors;
    if (!errors) return '';
    if (errors['required'])  return 'Este campo es obligatorio';
    if (errors['email'])     return 'Email inválido';
    if (errors['maxlength']) return `Máximo ${errors['maxlength'].requiredLength} caracteres`;
    return 'Campo inválido';
  }

  onSubmit(): void {
    this.submitted.set(true);
    if (this.form.invalid) return;

    const raw = this.form.getRawValue();
    this.saveRequested.emit({
      email:    raw.email.toLowerCase().trim(),
      name:     raw.name.trim(),
      surnames: raw.surnames.trim(),
    });
  }

  onCancel(): void {
    this.cancelled.emit();
  }
}
