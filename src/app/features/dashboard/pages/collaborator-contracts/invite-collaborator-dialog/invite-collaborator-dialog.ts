import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AlertService, DialogComponent } from '@apolo-energies/ui';
import { CollaboratorInvitationsService } from '../../../../../core/services/collaborator-invitations.service';
import { InvitationPersonType } from '../../../../../core/models/collaborator-invitation.model';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MESSAGE_MAX = 1000;

/**
 * "Invitar colaborador": el backend crea la invitación (o reenvía la pendiente de ese email)
 * y envía el enlace a /alta-colaborador?invitacion=… para que complete datos, documentos y firma.
 */
@Component({
  selector: 'app-invite-collaborator-dialog',
  standalone: true,
  imports: [DialogComponent],
  templateUrl: './invite-collaborator-dialog.html',
  styleUrls: ['../../collaborator-reviews/noche-legado.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InviteCollaboratorDialog {
  readonly open = input(false);
  /** true si se ha enviado la invitación. */
  readonly closed = output<boolean>();

  private readonly api = inject(CollaboratorInvitationsService);
  private readonly alert = inject(AlertService);

  protected readonly personType = signal<InvitationPersonType>('Individual');
  protected readonly fullName = signal('');
  protected readonly email = signal('');
  protected readonly companyName = signal('');
  protected readonly message = signal('');
  protected readonly touched = signal(false);
  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly messageMax = MESSAGE_MAX;

  protected readonly isCompany = computed(() => this.personType() === 'Company');
  protected readonly emailValid = computed(() => EMAIL_RE.test(this.email().trim()));
  protected readonly errors = computed(() => ({
    fullName: !this.fullName().trim() ? 'Indica el nombre y apellidos.' : null,
    email: !this.email().trim() ? 'Indica el email.' : !this.emailValid() ? 'El email no es válido.' : null,
    companyName: this.isCompany() && !this.companyName().trim() ? 'Indica la razón social.' : null,
  }));
  protected readonly valid = computed(() => Object.values(this.errors()).every(e => !e));

  constructor() {
    // Cada vez que se abre, el formulario empieza vacío.
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.personType.set('Individual');
        this.fullName.set('');
        this.email.set('');
        this.companyName.set('');
        this.message.set('');
        this.touched.set(false);
        this.sending.set(false);
        this.error.set(null);
      });
    });
  }

  protected value(ev: Event): string {
    return (ev.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  protected cancel(): void {
    if (this.sending()) return;
    this.closed.emit(false);
  }

  protected send(): void {
    this.touched.set(true);
    this.error.set(null);
    if (!this.valid() || this.sending()) return;

    const email = this.email().trim().toLowerCase();
    this.sending.set(true);
    this.api.create({
      fullName: this.fullName().trim(),
      email,
      personType: this.personType(),
      companyName: this.isCompany() ? this.companyName().trim() : null,
      message: this.message().trim() || null,
    }).subscribe({
      next: () => {
        this.sending.set(false);
        this.alert.show(`Invitación enviada a ${email}`, 'success', 5000);
        this.closed.emit(true);
      },
      error: (err: HttpErrorResponse) => {
        this.sending.set(false);
        this.error.set(this.errorMessage(err));
      },
    });
  }

  private errorMessage(err: HttpErrorResponse): string {
    const body = (err?.error ?? {}) as { code?: string; error?: string; message?: string };
    if (err?.status === 409 && body.code === 'already_collaborator') {
      return 'Ya hay un colaborador con este email y un contrato pendiente o en vigor. Búscalo en la pestaña Contratos.';
    }
    if (err?.status === 400) return body.error || body.message || 'Revisa los datos de la invitación.';
    if (err?.status === 403) return 'No tienes permiso para invitar colaboradores.';
    return 'No se pudo enviar la invitación. Inténtalo de nuevo.';
  }
}
