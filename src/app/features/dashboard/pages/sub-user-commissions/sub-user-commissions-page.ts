import { AccountPgNavComponent } from '../../../../shared/components/account-pg-nav/account-pg-nav';
import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef,
  Component, computed, inject, signal, TemplateRef, ViewChild, PLATFORM_ID,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { DataTableComponent, TableColumn } from '@apolo-energies/table';
import { AlertComponent, AlertService } from '@apolo-energies/ui';
import { ApoloIcons, XIcon, UiIconSource } from '@apolo-energies/icons';
import { SubUsersService, SubUser } from '../../../../core/services/sub-users.service';
import { UserService } from '../../../../core/services/user.service';
import { RefreshTokenService } from '../../../../core/services/refresh-token.service';
import { GlobalLoadingService } from '../../../../core/services/global-loading.service';
import { TableSkeletonComponent } from '../../../../shared/components/table-skeleton/table-skeleton.component';

interface SubUserRow extends SubUser {
  draftPercentage: string;
  saving: boolean;
}

@Component({
  selector: 'app-sub-user-commissions',
  standalone: true,
  imports: [AccountPgNavComponent, DataTableComponent, AlertComponent, FormsModule, ApoloIcons, TableSkeletonComponent],
  templateUrl: './sub-user-commissions-page.html',
  styleUrl: './sub-user-commissions-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubUserCommissionsPage implements AfterViewInit {
  private subUsersService      = inject(SubUsersService);
  private userService          = inject(UserService);
  private alertService         = inject(AlertService);
  private refreshTokenService  = inject(RefreshTokenService);
  private platformId           = inject(PLATFORM_ID);
  private cdr                  = inject(ChangeDetectorRef);
  private globalLoading        = inject(GlobalLoadingService);
  private route                = inject(ActivatedRoute);
  private router               = inject(Router);

  readonly data    = signal<SubUserRow[]>([]);
  readonly loading = signal(false);

  /** When set, the page is being used by a Master to manage the commercials of another collaborator. */
  readonly targetParentId   = signal<string | null>(null);
  readonly targetParentName = signal<string | null>(null);
  readonly isMasterMode     = computed(() => this.targetParentId() !== null);

  readonly title = computed(() =>
    this.isMasterMode()
      ? `Comisiones de ${this.targetParentName() ?? 'colaborador'}`
      : 'Comisiones de Comerciales',
  );

  readonly subtitle = computed(() =>
    this.isMasterMode()
      ? 'Asigna o modifica el porcentaje de comisión de cada comercial de este colaborador'
      : 'Asigna o modifica el porcentaje de comisión de cada comercial',
  );

  readonly emptyMessage = computed(() =>
    this.isMasterMode()
      ? 'Este colaborador aún no tiene comerciales.'
      : 'No tienes comerciales. Ve a "Comerciales" para crear el primero.',
  );

  readonly deleteIcon: UiIconSource = { type: 'apolo', icon: XIcon, size: 15 };

  @ViewChild('commTpl')   commTpl!:   TemplateRef<{ $implicit: SubUserRow }>;
  @ViewChild('actionsTpl') actionsTpl!: TemplateRef<{ $implicit: SubUserRow }>;

  columns: TableColumn<SubUserRow>[] = [
    { key: 'fullName', label: 'Comercial' },
    { key: 'email',    label: 'Email' },
    { key: 'comm',     label: 'Comisión (%)', align: 'center' },
    { key: 'actions',  label: 'Acciones',     align: 'center' },
  ];

  private get parentUserId(): string {
    return this.targetParentId() ?? this.refreshTokenService.getUserIdFromToken() ?? '';
  }

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.route.queryParamMap.subscribe(params => {
        const pid = params.get('parentUserId');
        if (pid) {
          this.targetParentId.set(pid);
          this.userService.getById(pid).subscribe({
            next: detail => this.targetParentName.set(detail?.fullName ?? null),
            error: () => this.targetParentName.set(null),
          });
        } else {
          this.targetParentId.set(null);
          this.targetParentName.set(null);
        }
        this.load();
      });
    }
  }

  ngAfterViewInit() {
    const commCol    = this.columns.find(c => c.key === 'comm');
    const actionsCol = this.columns.find(c => c.key === 'actions');
    if (commCol)    commCol.cellTemplate    = this.commTpl;
    if (actionsCol) actionsCol.cellTemplate = this.actionsTpl;
    this.cdr.markForCheck();
  }

  private load() {
    this.loading.set(true);
    this.globalLoading.start();

    const targetId = this.targetParentId();
    const source$ = targetId
      ? this.subUsersService.getSubUsersByParent(targetId)
      : this.subUsersService.getMySubUsers();

    source$.subscribe({
      next: rows => {
        this.data.set(rows.map(r => ({
          ...r,
          draftPercentage: r.commissionPercentage !== null ? String(r.commissionPercentage) : '',
          saving: false,
        })));
        this.loading.set(false);
        this.globalLoading.stop();
      },
      error: () => { this.loading.set(false); this.globalLoading.stop(); },
    });
  }

  onSave(row: SubUserRow) {
    const pct = parseFloat(row.draftPercentage);
    if (isNaN(pct) || pct < 0 || pct > 100) {
      this.alertService.show('El porcentaje debe estar entre 0 y 100', 'error');
      return;
    }

    row.saving = true;
    this.cdr.markForCheck();

    this.subUsersService.assignCommission({
      parentUserId: this.parentUserId,
      subUserId:    row.userId,
      percentage:   pct,
    }).subscribe({
      next: () => {
        row.commissionPercentage = pct;
        row.saving = false;
        this.alertService.show('Comisión asignada correctamente', 'success');
        this.cdr.markForCheck();
      },
      error: err => {
        row.saving = false;
        this.cdr.markForCheck();
        if (err.status === 400) {
          this.alertService.show('El porcentaje supera el límite permitido', 'error');
        } else {
          this.alertService.show('Error al asignar la comisión', 'error');
        }
      },
    });
  }

  onDelete(row: SubUserRow) {
    row.saving = true;
    this.cdr.markForCheck();

    const targetId = this.targetParentId();
    this.subUsersService.deleteCommission(row.userId, targetId ?? undefined).subscribe({
      next: () => {
        row.commissionPercentage = null;
        row.draftPercentage = '';
        row.saving = false;
        this.alertService.show('Comisión eliminada correctamente', 'success');
        this.cdr.markForCheck();
      },
      error: () => {
        row.saving = false;
        this.alertService.show('Error al eliminar la comisión', 'error');
        this.cdr.markForCheck();
      },
    });
  }

  goBackToUsers(): void {
    this.router.navigate(['/dashboard/settings/users']);
  }
}
