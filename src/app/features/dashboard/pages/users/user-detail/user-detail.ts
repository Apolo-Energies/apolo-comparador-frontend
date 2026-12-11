import { map } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { AccountHubNavComponent, AccountSection } from '../../../../../shared/components/account-hub-nav/account-hub-nav';
import {
  ChangeDetectionStrategy, Component, computed, inject, OnInit, signal, PLATFORM_ID,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '@apolo-energies/auth';
import { AlertComponent, AlertService, ButtonComponent, DialogComponent } from '@apolo-energies/ui';
import { DatePipe } from '@angular/common';
import { UserService } from '../../../../../core/services/user.service';
import { ContractService } from '../../../../../core/services/contract.service';
import { UserDetail } from '../../../../../core/models/user-detail.model';
import { getUserRoles } from '../../../../../core/helpers/auth.utils';
import { UserRole } from '../../../../../core/models/user-role';
import { EditUserModalComponent } from './edit-user-modal/edit-user-modal';
import { CustomerModalComponent } from './customer-modal/customer-modal';
import { DocumentsSectionComponent } from './documents-section/documents-section';
import { ContractActionButtonComponent } from '../../../../../shared/components/contract-action-button/contract-action-button.component';
import { GlobalLoadingService } from '../../../../../core/services/global-loading.service';
import {
  buildPersonalDataRows, buildUserDataRows, computeAllDocsVerified, computeDocUploadProgress,
} from './user-detail.helpers';
import { ContractPreviewController } from './contract-preview.controller';
import { ContractActionsController } from './contract-actions.controller';
import { UserApiCredentialsController } from './user-api-credentials.controller';
import { InputFieldComponent } from '@apolo-energies/ui';

@Component({
  selector: 'app-user-detail',
  standalone: true,
  imports: [AccountHubNavComponent,
    FormsModule,
    DatePipe,
    AlertComponent,
    ButtonComponent,
    InputFieldComponent,
    DialogComponent,
    EditUserModalComponent,
    CustomerModalComponent,
    DocumentsSectionComponent,
    ContractActionButtonComponent,
  ],
  templateUrl: './user-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserDetailPageComponent implements OnInit {
  private readonly route           = inject(ActivatedRoute);
  private readonly router          = inject(Router);
  private readonly userService     = inject(UserService);
  private readonly contractService = inject(ContractService);
  private readonly auth            = inject(AuthService);
  private readonly alertService    = inject(AlertService);
  private readonly sanitizer       = inject(DomSanitizer);
  private readonly platformId      = inject(PLATFORM_ID);
  private readonly globalLoading   = inject(GlobalLoadingService);

  private readonly apiCredsCtrl = new UserApiCredentialsController(this.userService, this.alertService);

  readonly loading           = signal(false);
  readonly user              = signal<UserDetail | null>(null);
  readonly showEditUserModal = signal(false);
  readonly showCustomerModal = signal(false);
  readonly customerModalMode = signal<'create' | 'edit'>('create');

  private userId = '';

  /** Pestaña Datos / Documentación / API Keys (?seccion=...). */
  readonly section = toSignal(
    this.route.queryParamMap.pipe(map(q => {
      const s = q.get('seccion');
      return (s === 'documentacion' || s === 'api-keys' ? s : 'datos') as AccountSection;
    })),
    { initialValue: 'datos' as AccountSection },
  );
  readonly profileId = signal<string | null>(null);

  // ── controllers: preview del contrato y acciones sobre el contrato ─────────
  private readonly preview = new ContractPreviewController(
    this.contractService, this.alertService, this.sanitizer,
    { isMaster: () => this.isMaster(), getContractId: () => this.user()?.contract?.id },
  );
  private readonly contractActions = new ContractActionsController(
    this.contractService, this.alertService,
    {
      getUserId:     () => this.userId,
      getContractId: () => this.user()?.contract?.id,
      onSuccess:     () => this.load(),
      onClosePreview: () => this.preview.close(),
    },
  );

  // Signals expuestos por referencia directa (mismo objeto) para no tocar el .html existente.
  readonly contractPreviewOpen = this.preview.open;
  readonly contractPreviewUrl  = this.preview.url;
  readonly loadingPreview      = this.preview.loading;

  readonly requestingSignature     = this.contractActions.requestingSignature;
  readonly requestingContract      = this.contractActions.requestingContract;
  readonly validatingContract      = this.contractActions.validatingContract;
  readonly rejectingContract       = this.contractActions.rejectingContract;
  readonly showContractRejectInput = this.contractActions.showContractRejectInput;
  readonly contractRejectReason    = this.contractActions.contractRejectReason;

  readonly isMaster = computed(() => {
    const roles = getUserRoles(this.auth.currentUser());
    return roles.includes('Master');
  });

  // API key personal: solo colaborador raíz (sin marca, sin padre) — mismo criterio que el
  // backend (CreateUserApiCredentialUseCase) — y solo un Master puede verla/gestionarla.
  // GET /user/{id} serializa Role como string (JsonStringEnumConverter global, ver
  // Program.cs) — UserDetail.role está mal tipado como `number`, de ahí el doble chequeo
  // (mismo patrón defensivo que ya usa users-page.helpers.ts). No existe `isSubUser` en esta
  // respuesta (ese campo solo viene en el listado/UserRow) — se usa parentUserId, que sí viene.
  readonly showApiKeysTab = computed(() => {
    const u = this.user();
    return this.isMaster() && !!u
      && (u.role === UserRole.COLLABORATOR || (u.role as unknown) === 'Colaborador')
      && u.brandId === null
      && u.parentUserId === null;
  });

  readonly credentials         = this.apiCredsCtrl.credentials;
  readonly loadingCredentials  = this.apiCredsCtrl.loading;
  readonly credentialLabel     = this.apiCredsCtrl.label;
  readonly creatingCredential  = this.apiCredsCtrl.creating;
  readonly justCreatedRawKey   = this.apiCredsCtrl.justCreatedRawKey;
  readonly rawKeyCopied        = signal(false);

  readonly hasCustomer         = computed(() => !!this.user()?.customer);
  readonly customerIdForAction = computed(() =>
    this.user()?.customerId ?? this.user()?.customer?.id ?? null
  );
  readonly availableActions    = computed(() => this.user()?.availableActions ?? []);
  readonly signatureStatus     = computed(() => this.user()?.contract?.signatureStatus ?? null);
  readonly completionPct       = computed(() => this.user()?.contract?.documents.completionPercentage ?? 0);
  readonly daysUntilExpiration = computed(() => this.user()?.contract?.daysUntilExpiration ?? null);
  readonly isInProgress        = computed(() => this.signatureStatus() === 'InProgress');
  readonly isSignedPending     = computed(() => this.signatureStatus() === 'SignedPending');
  readonly isSignedVerified    = computed(() => this.signatureStatus() === 'SignedVerified');
  readonly isSignedRejected    = computed(() => this.signatureStatus() === 'SignedRejected');

  // "Ver contrato" available to non-master as soon as they have customer data
  readonly canViewContract   = computed(() => !this.isMaster() && !!this.user()?.customer);

  // Master can validate/reject a contract when it is pending review
  readonly canReviewContract = computed(() => this.isMaster() && this.isSignedPending());

  readonly isExpiringSoon = computed(() => {
    const d = this.daysUntilExpiration();
    return d !== null && d >= 0 && d < 30;
  });

  // Document upload progress based on personType required list (works even without a contract)
  readonly docUploadProgress = computed(() => computeDocUploadProgress(this.user()));

  readonly missingDocCount = computed(() => {
    const p = this.docUploadProgress();
    return p.total - p.count;
  });

  readonly canRequestContract = computed(() => {
    if (this.isMaster()) return false;
    const { count, total } = this.docUploadProgress();
    if (total === 0 || count < total) return false;
    // Block only when already processing or successfully completed
    const status = this.signatureStatus();
    const blocked = ['InProgress', 'SignedPending', 'SignedVerified'];
    return !blocked.includes(status ?? '');
  });

  readonly allDocsVerified = computed(() => computeAllDocsVerified(this.user()?.contract));

  readonly hasSignatureRequest = computed(() => {
    const id = this.user()?.contract?.signatureRequestId;
    return !!id && id !== 'NULL';
  });

  readonly isSigned = computed(() => this.isSignedPending() || this.isSignedVerified());

  readonly personalDataRows = computed(() => buildPersonalDataRows(this.user()));
  readonly userDataRows     = computed(() => buildUserDataRows(this.user()));

  ngOnInit(): void {
    this.userId = this.route.snapshot.paramMap.get('id') ?? '';
    this.profileId.set(this.userId);
    if (isPlatformBrowser(this.platformId)) {
      this.load();
    }
  }

  load(): void {
    this.loading.set(true);
    this.globalLoading.start();
    this.userService.getById(this.userId).subscribe({
      next: u => {
        this.user.set(u);
        this.loading.set(false);
        this.globalLoading.stop();
        if (this.showApiKeysTab()) this.apiCredsCtrl.load(this.userId);
      },
      error: () => {
        this.loading.set(false);
        this.globalLoading.stop();
        this.alertService.show('Error al cargar el usuario', 'error');
        this.router.navigate(['/dashboard/settings/users']);
      },
    });
  }

  openCustomerModal(): void {
    this.customerModalMode.set(this.hasCustomer() ? 'edit' : 'create');
    this.showCustomerModal.set(true);
  }

  openContractPreview(): void { this.preview.openPreview(); }
  onContractSent(): void { this.preview.onContractSent(); }
  closeContractPreview(): void { this.preview.close(); }

  onRequestSignature(): void { this.contractActions.onRequestSignature(); }
  handleRequestContract(): void { this.contractActions.handleRequestContract(); }
  onValidateContract(): void { this.contractActions.onValidateContract(); }
  onRejectContractSubmit(): void { this.contractActions.onRejectContractSubmit(); }

  goBack(): void {
    this.router.navigate(['/dashboard/settings/users']);
  }

  setCredentialLabel(value: string): void { this.apiCredsCtrl.label.set(value); }

  createApiCredential(): void { this.apiCredsCtrl.create(this.userId); }

  revokeApiCredential(credentialId: string): void { this.apiCredsCtrl.revoke(credentialId, this.userId); }

  dismissRawKey(): void {
    this.apiCredsCtrl.dismissRawKey();
    this.rawKeyCopied.set(false);
  }

  copyRawKey(): void {
    const value = this.justCreatedRawKey();
    if (!value) return;
    navigator.clipboard.writeText(value).then(() => {
      this.rawKeyCopied.set(true);
      setTimeout(() => this.rawKeyCopied.set(false), 1500);
    });
  }

  // Para mandarle la clave al colaborador en un archivo en vez de copiarla a mano. Solo existe
  // en este momento (justCreatedRawKey) — no se puede re-generar después, ni acá ni en el backend.
  downloadRawKeyCsv(): void {
    const rawKey = this.justCreatedRawKey();
    if (!rawKey) return;

    const userName = this.user()?.fullName ?? 'colaborador';
    const rows = [
      ['colaborador', 'etiqueta', 'apiKey', 'creada'],
      [userName, this.credentialLabel().trim() || '(sin nombre)', rawKey, new Date().toISOString()],
    ];
    const csv = rows.map(row => row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\n');

    // El BOM es obligatorio para que Excel/Teams detecten UTF-8 solos (si no, los acentos salen
    // mal). El "sep=," fuerza el separador de columnas: en configuración regional en español,
    // Excel usa ";" por defecto (la coma es el separador decimal) y sin esto trata toda la fila
    // como una sola celda en vez de separarla.
    const blob = new Blob(['﻿sep=,\n' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `api-key-${userName.toLowerCase().replace(/\s+/g, '-')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
}
