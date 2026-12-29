import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DialogComponent } from '@apolo-energies/ui';
import { PaginatorComponent } from '@apolo-energies/table';
import { TableSkeletonComponent } from '../../../../../shared/components/table-skeleton/table-skeleton.component';
import { TermsNotificationService } from '../../../../../core/services/terms-notification.service';
import {
  TermsNotification, TermsNotificationDetail, TermsNotificationPage,
} from '../../../../../core/models/terms-notification.model';

const NEUTRAL = 'bg-muted text-muted-foreground ring-border';

/** Historial de avisos informativos de cambios del contrato, con el detalle de destinatarios. */
@Component({
  selector: 'app-terms-notifications-panel',
  standalone: true,
  imports: [DatePipe, RouterLink, DialogComponent, PaginatorComponent, TableSkeletonComponent],
  templateUrl: './terms-notifications-panel.html',
  styleUrls: ['../../collaborator-reviews/noche-legado.css', '../../collaborator-reviews/noche-legado-pg.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TermsNotificationsPanel {
  private readonly api = inject(TermsNotificationService);

  protected readonly page = signal(1);
  protected readonly pageSize = signal(25);
  protected readonly loading = signal(false);
  protected readonly error = signal(false);
  protected readonly result = signal<TermsNotificationPage | null>(null);
  protected readonly items = computed(() => this.result()?.items ?? []);

  protected readonly detailOpen = signal(false);
  protected readonly detail = signal<TermsNotificationDetail | null>(null);
  protected readonly detailLoading = signal(false);
  protected readonly detailError = signal(false);
  protected readonly recipientFilter = signal<'all' | 'Sent' | 'Failed' | 'Pending'>('all');
  protected readonly recipients = computed(() => {
    const list = this.detail()?.recipients ?? [];
    const f = this.recipientFilter();
    return f === 'all' ? list : list.filter(r => r.status === f);
  });
  protected readonly recipientFilters = computed(() => {
    const total = this.detail()?.recipients.length ?? 0;
    return [
      { v: 'all' as const,     l: `Todos (${total})` },
      { v: 'Sent' as const,    l: `Enviados (${this.countBy('Sent')})` },
      { v: 'Failed' as const,  l: `Fallidos (${this.countBy('Failed')})` },
      { v: 'Pending' as const, l: `Pendientes (${this.countBy('Pending')})` },
    ];
  });
  private selectedId: string | null = null;

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(false);
    this.api.list(this.page(), this.pageSize()).subscribe({
      next: res => { this.result.set(res); this.loading.set(false); },
      error: () => { this.error.set(true); this.loading.set(false); },
    });
  }

  protected onPage(p: number): void { this.page.set(p); this.load(); }
  protected onPageSize(s: number): void { this.pageSize.set(s); this.page.set(1); this.load(); }

  protected open(n: TermsNotification): void {
    this.selectedId = n.id;
    this.detail.set(null);
    this.recipientFilter.set('all');
    this.detailOpen.set(true);
    this.loadDetail();
  }

  protected loadDetail(): void {
    if (!this.selectedId) return;
    this.detailLoading.set(true);
    this.detailError.set(false);
    this.api.get(this.selectedId).subscribe({
      next: d => { this.detail.set(d); this.detailLoading.set(false); },
      error: () => { this.detailError.set(true); this.detailLoading.set(false); },
    });
  }

  protected close(): void {
    this.detailOpen.set(false);
    this.selectedId = null;
  }

  protected statusLabel(status: string): string {
    switch (status) {
      case 'Queued':              return 'En cola';
      case 'Sending':             return 'Enviando';
      case 'Completed':           return 'Enviado';
      case 'CompletedWithErrors': return 'Enviado con errores';
      default:                    return status;
    }
  }

  protected statusBadge(status: string): string {
    switch (status) {
      case 'Completed':           return 'bg-success/15 text-success ring-success/30';
      case 'CompletedWithErrors': return 'bg-warning/15 text-warning ring-warning/30';
      case 'Sending':             return 'bg-primary-button/15 text-primary-button ring-primary-button/30';
      default:                    return NEUTRAL;
    }
  }

  protected recipientLabel(status: string): string {
    switch (status) {
      case 'Sent':    return 'Enviado';
      case 'Failed':  return 'Fallido';
      case 'Pending': return 'Pendiente';
      default:        return status;
    }
  }

  protected recipientBadge(status: string): string {
    switch (status) {
      case 'Sent':   return 'bg-success/15 text-success ring-success/30';
      case 'Failed': return 'bg-danger/15 text-danger ring-danger/30';
      default:       return NEUTRAL;
    }
  }

  protected countBy(status: string): number {
    return (this.detail()?.recipients ?? []).filter(r => r.status === status).length;
  }
}
