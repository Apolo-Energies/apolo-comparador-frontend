import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { AlertService, ButtonComponent, DialogComponent, InputFieldComponent } from '@apolo-energies/ui';
import { FileText, LucideAngularModule } from 'lucide-angular';
import { BrandService } from '../../../../../../core/services/brand.service';
import { UserService } from '../../../../../../core/services/user.service';
import { ProviderService } from '../../../../../../core/services/provider.service';
import { BrandSummary, BRAND_IMAGE_KIND_DEFS, BRAND_MODULE_DEFS } from '../../../../../../core/models/brand.model';
import { BrandFormController, BrandFormSection } from '../../brand-form.controller';
import { BrandImagesController } from '../../brand-images.controller';
import { BrandModulesController } from '../../brand-modules.controller';
import { BrandUserController } from '../../brand-user.controller';
import { BrandProvidersController } from '../../brand-providers.controller';
import { BrandTariffScopeController } from '../../brand-tariff-scope.controller';
import { BrandApiCredentialsController } from '../../brand-api-credentials.controller';
import { BrandComercialesController } from '../../brand-comerciales.controller';
import { BrandLoaderComponent } from '../../../../../../shared/components/brand-loader/brand-loader.component';
import { DelegationPickerModalComponent } from '../../../users/delegation-picker-modal/delegation-picker-modal.component';
import { Delegation } from '../../../../../../core/models/delegation.model';

/**
 * Modal de marcas blancas: alta (nombre + slug) y, una vez creada/
 * seleccionada, tabs Imágenes/Módulos. El botón de colores navega a
 * `BrandEditPageComponent` (página propia, por el preview en vivo del PDF).
 */
@Component({
  selector: 'app-brand-form-dialog',
  standalone: true,
  imports: [DialogComponent, ButtonComponent, InputFieldComponent, LucideAngularModule, BrandLoaderComponent, DatePipe, DelegationPickerModalComponent],
  templateUrl: './brand-form-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrandFormDialogComponent {
  readonly open  = input(false);
  readonly brand = input<BrandSummary | null>(null);

  readonly openChange = output<boolean>();
  readonly saved      = output<void>();

  private readonly brandService    = inject(BrandService);
  private readonly userService    = inject(UserService);
  private readonly providerService = inject(ProviderService);
  private readonly alert          = inject(AlertService);
  private readonly platformId     = inject(PLATFORM_ID);
  private readonly router         = inject(Router);

  private readonly imagesCtrl    = new BrandImagesController(this.brandService, this.alert);
  private readonly modulesCtrl   = new BrandModulesController(this.brandService, this.alert);
  private readonly userCtrl      = new BrandUserController(this.userService, this.brandService, this.alert);
  private readonly providersCtrl   = new BrandProvidersController(this.brandService, this.providerService, this.alert);
  private readonly tariffScopeCtrl = new BrandTariffScopeController(this.brandService, this.providerService, this.alert);
  private readonly apiCredsCtrl    = new BrandApiCredentialsController(this.brandService, this.alert);
  private readonly comercialesCtrl = new BrandComercialesController(this.brandService, this.alert);
  private readonly form            = new BrandFormController(this.brandService, this.alert, this.imagesCtrl, this.modulesCtrl, this.userCtrl, this.providersCtrl, this.tariffScopeCtrl, this.apiCredsCtrl, this.comercialesCtrl);

  readonly imageKindDefs = BRAND_IMAGE_KIND_DEFS;
  readonly colorsIcon    = FileText;

  readonly moduleGroups = computed(() => {
    const groups = new Map<string, typeof BRAND_MODULE_DEFS>();
    for (const def of BRAND_MODULE_DEFS) {
      if (!groups.has(def.group)) groups.set(def.group, []);
      groups.get(def.group)!.push(def);
    }
    return Array.from(groups.entries()).map(([group, defs]) => ({ group, defs }));
  });

  readonly isEdit  = this.form.isEdit;
  readonly loading = this.form.loading;
  readonly section = this.form.section;

  readonly name      = this.form.name;
  readonly slug      = this.form.slug;
  readonly creating  = this.form.creating;
  readonly brandName = this.form.brandName;
  readonly brandSlug = this.form.brandSlug;

  readonly imageRows    = this.imagesCtrl.rows;
  readonly savingImages = this.imagesCtrl.saving;

  readonly modules       = this.modulesCtrl.modules;
  readonly savingModules = this.modulesCtrl.saving;

  readonly loadingUser  = this.userCtrl.loading;
  readonly existingUser = this.userCtrl.existing;
  readonly userEmail    = this.userCtrl.email;
  readonly userName     = this.userCtrl.name;
  readonly userSurnames = this.userCtrl.surnames;
  readonly userPhone    = this.userCtrl.phone;
  readonly creatingUser = this.userCtrl.creating;

  readonly providerCatalog   = this.providersCtrl.catalog;
  readonly selectedProviders = this.providersCtrl.selected;
  readonly savingProviders   = this.providersCtrl.saving;

  readonly tariffTree         = this.tariffScopeCtrl.tree;
  readonly loadingTariffTree  = this.tariffScopeCtrl.loadingTree;
  readonly savingTariffScope  = this.tariffScopeCtrl.saving;

  readonly credentials         = this.apiCredsCtrl.credentials;
  readonly loadingCredentials  = this.apiCredsCtrl.loading;
  readonly credentialLabel     = this.apiCredsCtrl.label;
  readonly creatingCredential  = this.apiCredsCtrl.creating;
  readonly justCreatedRawKey   = this.apiCredsCtrl.justCreatedRawKey;
  readonly rawKeyCopied        = signal(false);

  readonly selectedComerciales = this.comercialesCtrl.selected;
  readonly savingComerciales   = this.comercialesCtrl.saving;
  readonly selectedUserDelegationIds = this.userCtrl.selectedDelegationIds;

  constructor() {
    if (!isPlatformBrowser(this.platformId)) return;
    effect(() => {
      const isOpen = this.open();
      const brand  = this.brand();
      if (!isOpen) return;
      // reset() reads/writes señales de los sub-controllers (ej. BrandImagesController.rows
      // vía revokeAllPreviews()); sin `untracked`, esos reads quedan como dependencia del
      // efecto y el write posterior lo vuelve a disparar — loop infinito que congela la pestaña.
      untracked(() => this.form.reset(brand));
    });
  }

  setName(value: string): void { this.form.setName(value); }
  setSlug(value: string): void { this.form.setSlug(value); }
  isFieldInvalid(field: string): boolean { return this.form.isFieldInvalid(field); }
  markTouched(field: string): void { this.form.markTouched(field); }
  setSection(s: BrandFormSection): void { this.form.setSection(s); }

  create(): void {
    this.form.create({ onSaved: () => this.saved.emit() });
  }

  addImageRow(kind: string): void { this.imagesCtrl.addRow(kind); }
  removeImageRow(i: number): void { this.imagesCtrl.removeRow(i); }
  setImageKind(i: number, kind: string): void { this.imagesCtrl.setKind(i, kind); }
  setImageSortOrder(i: number, value: string): void { this.imagesCtrl.setSortOrder(i, Number(value) || 0); }

  uploadImageFile(i: number, event: Event): void {
    const id = this.form.brandId();
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!id || !file) return;
    this.imagesCtrl.uploadFile(id, i, file);
  }

  saveImages(): void {
    const id = this.form.brandId();
    if (!id) return;
    this.imagesCtrl.save(id, { onSaved: () => this.saved.emit() });
  }

  isModuleEnabled(code: string): boolean {
    return this.modules().find(m => m.code === code)?.isEnabled ?? false;
  }

  toggleModule(code: string): void { this.modulesCtrl.toggle(code); }

  saveModules(): void {
    const id = this.form.brandId();
    if (!id) return;
    this.modulesCtrl.save(id, { onSaved: () => this.saved.emit() });
  }

  isUserFieldInvalid(field: string): boolean { return this.userCtrl.isFieldInvalid(field); }
  markUserTouched(field: string): void { this.userCtrl.markTouched(field); }
  toggleUserDelegation(delegationId: number): void { this.userCtrl.toggleDelegation(delegationId); }
  isUserDelegationSelected(delegationId: number): boolean {
    return this.selectedUserDelegationIds().includes(delegationId);
  }

  createUser(): void {
    const id = this.form.brandId();
    if (!id) return;
    this.userCtrl.create(id);
  }

  readonly comercialPickerOpen = this.comercialesCtrl.pickerOpen;
  openComercialPicker(): void { this.comercialesCtrl.openPicker(); }
  onComercialPickerClosed(): void { this.comercialesCtrl.onPickerClosed(); }
  onComercialSelected(delegation: Delegation): void { this.comercialesCtrl.addFromDelegation(delegation); }
  removeComercialRow(i: number): void { this.comercialesCtrl.removeRow(i); }
  setComercialLabel(i: number, value: string): void { this.comercialesCtrl.setLabel(i, value); }

  saveComerciales(): void {
    const id = this.form.brandId();
    if (!id) return;
    this.comercialesCtrl.save(id, { onSaved: () => this.saved.emit() });
  }

  addProviderRow(): void { this.providersCtrl.addRow(); }
  removeProviderRow(i: number): void { this.providersCtrl.removeRow(i); }
  setProviderId(i: number, providerId: string): void { this.providersCtrl.setProviderId(i, Number(providerId)); }
  moveProviderUp(i: number): void { this.providersCtrl.moveUp(i); }
  moveProviderDown(i: number): void { this.providersCtrl.moveDown(i); }

  saveProviders(): void {
    const id = this.form.brandId();
    if (!id) return;
    this.providersCtrl.save(id, {
      onSaved: () => {
        this.saved.emit();
        // El principal pudo haber cambiado de orden — recarga el árbol de tarifas con el nuevo.
        const principal = this.providersCtrl.selected()[0]?.providerId;
        if (principal != null) this.tariffScopeCtrl.loadTree(principal);
      },
    });
  }

  isTariffEnabled(id: number):  boolean { return this.tariffScopeCtrl.isTariffEnabled(id); }
  isProductEnabled(id: number): boolean { return this.tariffScopeCtrl.isProductEnabled(id); }
  toggleTariff(id: number):  void { this.tariffScopeCtrl.toggleTariff(id); }
  toggleProduct(id: number): void { this.tariffScopeCtrl.toggleProduct(id); }

  saveTariffScope(): void {
    const id = this.form.brandId();
    if (!id) return;
    this.tariffScopeCtrl.save(id, { onSaved: () => this.saved.emit() });
  }

  setCredentialLabel(value: string): void { this.apiCredsCtrl.label.set(value); }

  createApiCredential(): void {
    const id = this.form.brandId();
    if (!id) return;
    // Al crear la primera key, activa el módulo "Integración API" de la marca
    // automáticamente (el sidebar del admin de marca lo usa para mostrar/ocultar el ítem).
    this.apiCredsCtrl.create(id, () => this.modulesCtrl.autoEnable(id, 'apiIntegration'));
  }

  revokeApiCredential(credentialId: string): void {
    const id = this.form.brandId();
    if (!id) return;
    this.apiCredsCtrl.revoke(credentialId, id);
  }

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

  // Para mandarle la clave al partner en un archivo en vez de copiarla a mano. Solo existe en
  // este momento (justCreatedRawKey) — no se puede re-generar después, ni acá ni en el backend.
  downloadRawKeyCsv(): void {
    const rawKey = this.justCreatedRawKey();
    if (!rawKey) return;

    const brandName = this.brandName() ?? 'marca';
    const rows = [
      ['marca', 'etiqueta', 'apiKey', 'creada'],
      [brandName, this.credentialLabel().trim() || '(sin nombre)', rawKey, new Date().toISOString()],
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
    link.download = `api-key-${brandName.toLowerCase().replace(/\s+/g, '-')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  goToColors(): void {
    const id = this.form.brandId();
    if (!id) return;
    this.close();
    this.router.navigate(['/dashboard/brands', id]);
  }

  close(): void {
    this.openChange.emit(false);
  }
}
