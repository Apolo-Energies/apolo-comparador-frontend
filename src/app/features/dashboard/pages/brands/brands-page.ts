import { ChangeDetectionStrategy, Component, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AlertComponent, AlertService, ButtonComponent } from '@apolo-energies/ui';
import { BrandService } from '../../../../core/services/brand.service';
import { BrandSubdomain, BrandSummary } from '../../../../core/models/brand.model';
import { BrandFormDialogComponent } from './components/brand-form-dialog/brand-form-dialog';
import { BrandLoaderComponent } from '../../../../shared/components/brand-loader/brand-loader.component';

@Component({
  selector: 'app-brands-page',
  standalone: true,
  imports: [AlertComponent, ButtonComponent, BrandFormDialogComponent, BrandLoaderComponent],
  templateUrl: './brands-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrandsPageComponent {
  private readonly brandService = inject(BrandService);
  private readonly alert        = inject(AlertService);
  private readonly platformId   = inject(PLATFORM_ID);

  readonly loading   = signal(false);
  readonly loadError = signal(false);
  readonly data      = signal<BrandSummary[]>([]);

  readonly formOpen  = signal(false);
  readonly formBrand = signal<BrandSummary | null>(null);

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.load();
    }
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.brandService.list().subscribe({
      next: list => {
        this.data.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
        this.alert.show('No se pudo cargar el listado de marcas.', 'error', 4000);
      },
    });
  }

  openCreate(): void {
    this.formBrand.set(null);
    this.formOpen.set(true);
  }

  openEdit(brand: BrandSummary): void {
    this.formBrand.set(brand);
    this.formOpen.set(true);
  }

  onFormOpenChange(open: boolean): void {
    this.formOpen.set(open);
    if (!open) this.formBrand.set(null);
  }

  onFormSaved(): void {
    this.load();
  }

  /** Slugs con una petición de subdominio en curso. */
  readonly provisioning = signal<ReadonlySet<string>>(new Set());

  /** Crea el subdominio (marcas anteriores) o vuelve a comprobarlo / reintentarlo. */
  provisionSubdomain(row: BrandSummary): void {
    if (this.provisioning().has(row.slug)) return;
    this.provisioning.update(s => new Set(s).add(row.slug));
    this.brandService.provisionSubdomain(row.slug).subscribe({
      next: subdomain => {
        this.done(row.slug);
        this.data.update(list => list.map(b => (b.id === row.id ? { ...b, subdomain } : b)));
        this.alert.show(SUBDOMAIN_MESSAGES[subdomain.status](subdomain), subdomain.status === 'Failed' ? 'error' : 'success', 6000);
      },
      error: err => {
        this.done(row.slug);
        this.alert.show(err?.error?.detail ?? 'No se pudo crear el subdominio.', 'error', 5000);
      },
    });
  }

  private done(slug: string): void {
    this.provisioning.update(s => {
      const next = new Set(s);
      next.delete(slug);
      return next;
    });
  }
}

const SUBDOMAIN_MESSAGES: Record<BrandSubdomain['status'], (s: BrandSubdomain) => string> = {
  Active:  s => `${s.host} ya está funcionando.`,
  Pending: s => `${s.host} creado. Puede tardar unos minutos en funcionar (DNS y certificado).`,
  Failed:  s => `No se pudo crear ${s.host}: ${s.error ?? 'error desconocido'}`,
};
