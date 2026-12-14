import { PagerComponent } from '../../../../shared/ui/pager/pager';
import {
  AfterViewInit, ChangeDetectionStrategy, Component, PLATFORM_ID, TemplateRef, ViewChild,
  computed, inject, signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { DataTableComponent, TableColumn } from '@apolo-energies/table';
import { AlertComponent, AlertService, ButtonComponent } from '@apolo-energies/ui';
import { AuthService } from '@apolo-energies/auth';
import { ApoloIcons, DateIcon, UiIconSource } from '@apolo-energies/icons';
import { UserService } from '../../../../core/services/user.service';
import { UserRole } from '../../../../core/models/user-role';
import { TableSkeletonComponent } from '../../../../shared/components/table-skeleton/table-skeleton.component';
import { UserActionsMenuComponent, UserRow } from '../users/user-actions-menu/user-actions-menu.component';
import { appendBasicColumnsExtras, BASIC_USER_COLUMNS, formatUserCreatedAt } from '../users/users-page.helpers';
import { AddCollaboratorModalComponent, CollaboratorFormValue } from './add-collaborator-modal/add-collaborator-modal';

@Component({
  selector: 'app-my-brand-collaborators',
  standalone: true,
  imports: [
    DataTableComponent, PagerComponent, AlertComponent, ButtonComponent,
    TableSkeletonComponent, UserActionsMenuComponent, AddCollaboratorModalComponent, ApoloIcons,
  ],
  templateUrl: './my-brand-collaborators-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyBrandCollaboratorsPage implements AfterViewInit {
  @ViewChild('createdAtCellTpl') private createdAtCellTpl!: TemplateRef<{ $implicit: UserRow }>;
  @ViewChild('actionsTpl')       private actionsTpl!:       TemplateRef<{ $implicit: UserRow }>;

  private readonly auth        = inject(AuthService);
  private readonly userService = inject(UserService);
  private readonly alert       = inject(AlertService);
  private readonly platformId  = inject(PLATFORM_ID);

  readonly dateIconSrc: UiIconSource = { type: 'apolo', icon: DateIcon, size: 16 };
  readonly formatDate  = formatUserCreatedAt;

  readonly loading   = signal(false);
  readonly loadError = signal(false);
  readonly data      = signal<UserRow[]>([]);
  // Mismas columnas que Usuarios (vista básica: Nombre/Email/Rol/Estado/Energy Expert/Comisión/Fecha de alta).
  readonly columns   = signal<TableColumn<UserRow>[]>(BASIC_USER_COLUMNS);

  readonly currentPage = signal(1);
  readonly pageSize    = signal(10);
  readonly totalCount  = signal(0);
  readonly totalPages  = computed(() => Math.max(1, Math.ceil(this.totalCount() / this.pageSize())));

  readonly modalOpen = signal(false);
  readonly saving    = signal(false);

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.load();
    }
  }

  ngAfterViewInit(): void {
    this.columns.set(appendBasicColumnsExtras(BASIC_USER_COLUMNS, this.createdAtCellTpl, this.actionsTpl));
  }

  load(): void {
    const myId = this.auth.currentUser()?.id as string | undefined;
    if (!myId) return;

    this.loading.set(true);
    this.loadError.set(false);
    this.userService.getByFilters({
      parentUserId: myId,
      page:         this.currentPage(),
      pageSize:     this.pageSize(),
    }).subscribe({
      next: page => {
        this.data.set(page.items as unknown as UserRow[]);
        this.totalCount.set(page.totalCount);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
        this.alert.show('No se pudo cargar el listado de colaboradores.', 'error', 4000);
      },
    });
  }

  onPageChange(page: number): void {
    this.currentPage.set(page);
    this.load();
  }

  onPageSizeChange(size: number): void {
    this.pageSize.set(size);
    this.currentPage.set(1);
    this.load();
  }

  openCreate(): void {
    this.modalOpen.set(true);
  }

  onCancel(): void {
    this.modalOpen.set(false);
  }

  onCreate(value: CollaboratorFormValue): void {
    this.saving.set(true);
    // No se manda brandId ni parentUserId: el backend los hereda del creador
    // cuando quien llama no es Master (admin de marca creando su propio colaborador).
    this.userService.create({
      personType: 0,
      email:      value.email,
      name:       value.name,
      surnames:   value.surnames,
      role:       UserRole.COLLABORATOR,
    }).subscribe({
      next: () => {
        this.alert.show('Colaborador creado correctamente', 'success');
        this.modalOpen.set(false);
        this.saving.set(false);
        this.currentPage.set(1);
        this.load();
      },
      error: err => {
        this.saving.set(false);
        if (err.status === 409 || err.status === 400) {
          this.alert.show('Ya existe un usuario con ese email', 'error');
        } else {
          this.alert.show('Error al crear el colaborador', 'error');
        }
      },
    });
  }
}
