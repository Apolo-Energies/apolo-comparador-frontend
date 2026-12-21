import { ChangeDetectionStrategy, Component, computed, inject, input, OnDestroy, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { AlertService, ButtonComponent, DialogComponent, InputFieldComponent } from '@apolo-energies/ui';
import { LucideAngularModule, Check, Copy, ExternalLink } from 'lucide-angular';
import { UserService } from '../../../../../../core/services/user.service';
import { PartnerDocsService } from '../../../../../../core/services/partner-docs.service';
import {
  ApiKeyAccess,
  CreateUserApiCredentialResponse,
  UserApiCredential,
} from '../../../../../../core/models/user-detail.model';

type KeyStatus = 'active' | 'expired' | 'revoked';

const PORTAL_SCOPE = 'portal';

/**
 * Claves de API de un colaborador raíz (las gestiona un Master o él mismo desde "Mi perfil"). Una clave "portal" le da a su sistema lo
 * mismo que ve él en el portal (API para colaboradores); "partner" es la API antigua de
 * comparador e IBAN. La clave completa solo existe en memoria justo después de crearla.
 */
@Component({
  selector: 'app-api-keys-section',
  standalone: true,
  imports: [DatePipe, ButtonComponent, InputFieldComponent, DialogComponent, LucideAngularModule],
  templateUrl: './api-keys-section.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApiKeysSectionComponent implements OnInit, OnDestroy {
  private readonly userService = inject(UserService);
  private readonly docs = inject(PartnerDocsService);
  private readonly alert = inject(AlertService);

  readonly userId = input.required<string>();
  readonly userName = input<string>('');
  /** El propio colaborador gestionando sus claves desde "Mi perfil" (no un Master). */
  readonly selfService = input<boolean>(false);

  protected readonly CopyIcon = Copy;
  protected readonly CheckIcon = Check;
  protected readonly ExternalLinkIcon = ExternalLink;

  readonly docsUrl = this.docs.getCollaboratorDocsUrl();

  // Listado
  readonly credentials = signal<UserApiCredential[]>([]);
  readonly loading = signal(false);

  // Formulario de alta
  readonly label = signal('');
  readonly access = signal<ApiKeyAccess>('portal');
  readonly expiresOn = signal(''); // AAAA-MM-DD; vacío = no caduca
  readonly creating = signal(false);

  // Clave recién creada (solo en memoria, se muestra una vez)
  readonly created = signal<CreateUserApiCredentialResponse | null>(null);
  readonly copyMessage = signal(''); // live region: "Clave copiada" / "No se pudo copiar"
  readonly copiedTarget = signal<'key' | 'instructions' | null>(null);
  private copyTimer?: ReturnType<typeof setTimeout>;
  private lastAnnouncement = '';

  // Confirmación de anulación
  readonly revoking = signal<UserApiCredential | null>(null);
  readonly revokeInProgress = signal(false);

  readonly today = new Date().toISOString().slice(0, 10);

  readonly expiryError = computed(() => {
    const value = this.expiresOn();
    return value && value <= this.today ? 'La fecha de caducidad tiene que ser posterior a hoy.' : '';
  });

  readonly createdIsPortal = computed(() => this.created()?.scopes.includes(PORTAL_SCOPE) ?? false);

  load(): void {
    this.loading.set(true);
    this.userService.listApiCredentials(this.userId()).subscribe({
      next: list => { this.credentials.set(list); this.loading.set(false); },
      error: () => { this.credentials.set([]); this.loading.set(false); },
    });
  }

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    clearTimeout(this.copyTimer);
    this.created.set(null); // la clave no sobrevive a salir de la ficha
  }

  create(): void {
    if (this.creating() || this.expiryError()) return;
    this.creating.set(true);

    const expiresOn = this.expiresOn();
    this.userService.createApiCredential(this.userId(), {
      label: this.label().trim() || undefined,
      scopes: this.access() === 'portal' ? [PORTAL_SCOPE] : undefined,
      // Fin del día elegido, en UTC: la clave vale todo ese día.
      expiresAt: expiresOn ? `${expiresOn}T23:59:59Z` : undefined,
    }).subscribe({
      next: res => {
        this.creating.set(false);
        this.created.set(res);
        this.label.set('');
        this.expiresOn.set('');
        this.access.set('portal');
        this.load();
      },
      error: (err: { status?: number; error?: { error?: unknown } }) => {
        this.creating.set(false);
        // 400 trae un motivo pensado para el usuario (p. ej. el tope de claves activas).
        const reason = err?.status === 400 && typeof err.error?.error === 'string' ? err.error.error : null;
        this.alert.show(reason ?? 'No se pudo crear la clave. Inténtalo de nuevo.', 'error', 6000);
      },
    });
  }

  dismissCreated(): void {
    this.created.set(null);
    this.copiedTarget.set(null);
  }

  copyKey(): void {
    const key = this.created()?.rawKey;
    if (key) this.copy(key, 'key', 'Clave copiada');
  }

  // Mensaje para el colaborador SIN la clave: la clave va por otro canal.
  copyInstructions(): void {
    const name = this.userName().split(' ')[0] || '';
    const text = [
      `Hola${name ? ' ' + name : ''}:`,
      '',
      'Ya tienes acceso a la API para colaboradores. Con ella tu sistema (CRM, ERP, scripts…) puede hacer lo mismo que haces en el portal: consultar tus contratos y su estado, dar de alta clientes, descargar facturas, ver tus comisiones y más.',
      '',
      `Documentación (explica cada operación y permite probarla): ${this.docsUrl}`,
      '',
      'Tu clave te la envío por otro canal. Guárdala como una contraseña: quien la tenga actúa en tu nombre.',
    ].join('\n');
    this.copy(text, 'instructions', 'Instrucciones copiadas');
  }

  downloadCsv(): void {
    const created = this.created();
    if (!created) return;
    const userName = this.userName() || 'colaborador';
    const rows = [
      ['colaborador', 'etiqueta', 'acceso', 'apiKey', 'caduca', 'documentacion'],
      [
        userName,
        created.label || '(sin nombre)',
        this.createdIsPortal() ? 'portal' : 'partners',
        created.rawKey,
        created.expiresAt ?? '',
        this.createdIsPortal() ? this.docsUrl : '',
      ],
    ];
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    // BOM para que Excel detecte UTF-8; "sep=," porque en es-ES Excel separa por ";".
    const blob = new Blob(['﻿sep=,\n' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `api-key-${userName.toLowerCase().replace(/\s+/g, '-')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  askRevoke(credential: UserApiCredential): void {
    this.revoking.set(credential);
  }

  cancelRevoke(): void {
    if (!this.revokeInProgress()) this.revoking.set(null);
  }

  confirmRevoke(): void {
    const credential = this.revoking();
    if (!credential || this.revokeInProgress()) return;
    this.revokeInProgress.set(true);
    this.userService.revokeApiCredential(credential.id).subscribe({
      next: () => {
        this.revokeInProgress.set(false);
        this.revoking.set(null);
        this.alert.show('Clave anulada. Ya no funciona.', 'success', 3000);
        this.load();
      },
      error: () => {
        this.revokeInProgress.set(false);
        this.alert.show('No se pudo anular la clave. Inténtalo de nuevo.', 'error', 4000);
      },
    });
  }

  statusOf(c: UserApiCredential): KeyStatus {
    if (!c.isActive || c.revokedAt) return 'revoked';
    if (c.expiresAt && new Date(c.expiresAt).getTime() <= Date.now()) return 'expired';
    return 'active';
  }

  isPortal(c: UserApiCredential): boolean {
    return c.scopes?.includes(PORTAL_SCOPE) ?? false;
  }

  private copy(text: string, target: 'key' | 'instructions', okMessage: string): void {
    clearTimeout(this.copyTimer);
    navigator.clipboard.writeText(text).then(
      () => this.report(target, okMessage),
      () => this.report(null, 'No se pudo copiar. Selecciona el texto y cópialo a mano.'),
    );
  }

  // La misma frase es el aviso visible y el que lee el lector de pantalla (role="status").
  private report(target: 'key' | 'instructions' | null, message: string): void {
    // VoiceOver no repite un mensaje idéntico al anterior: un espacio duro lo hace distinto.
    const announced = message === this.lastAnnouncement ? message + ' ' : message;
    this.lastAnnouncement = announced;
    this.copiedTarget.set(target);
    this.copyMessage.set(announced);
    this.copyTimer = setTimeout(() => {
      this.copiedTarget.set(null);
      this.copyMessage.set('');
    }, 2000);
  }
}
