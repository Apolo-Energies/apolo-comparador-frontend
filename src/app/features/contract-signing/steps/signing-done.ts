import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ContractSigningStore } from '../contract-signing.store';

/** Contrato firmado: recién firmado en esta visita o ya firmado antes de abrir el enlace. */
@Component({
  selector: 'app-signing-done',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe],
  template: `
    <div class="su-fade-in mx-auto max-w-xl pt-4 text-center sm:pt-8">
      <div class="mx-auto flex size-16 items-center justify-center rounded-full bg-success/15 ring-8 ring-success/[0.06]">
        <svg class="size-8 text-success" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
      </div>
      @if (justSigned()) {
        <h1 class="mt-6 text-2xl font-semibold tracking-tight sm:text-3xl">¡Contrato firmado!</h1>
        <p class="mt-2 text-[15px] text-muted-foreground">
          Gracias, {{ firstName() }}. Te hemos enviado una copia firmada y el certificado de evidencias a
          <span class="font-medium text-foreground">{{ info()?.maskedEmail }}</span>.
        </p>
      } @else {
        <h1 class="mt-6 text-2xl font-semibold tracking-tight sm:text-3xl">Este contrato ya está firmado</h1>
        <p class="mt-2 text-[15px] text-muted-foreground">
          No tienes que hacer nada más. Puedes descargar tu copia firmada y el certificado de evidencias.
        </p>
      }

      <dl class="su-card mt-8 divide-y divide-border text-left text-sm">
        @if (reference(); as ref) {
          <div class="flex justify-between gap-4 px-5 py-3"><dt class="text-muted-foreground">Referencia</dt><dd class="font-mono font-semibold">{{ ref }}</dd></div>
        }
        <div class="flex justify-between gap-4 px-5 py-3"><dt class="text-muted-foreground">Firmante</dt><dd class="truncate text-right">{{ info()?.signerName }}</dd></div>
        @if (info()?.personType === 'Company' && info()?.companyName) {
          <div class="flex justify-between gap-4 px-5 py-3"><dt class="text-muted-foreground">Empresa</dt><dd class="truncate text-right">{{ info()?.companyName }}</dd></div>
        }
        @if (signedAt(); as at) {
          <div class="flex justify-between gap-4 px-5 py-3"><dt class="text-muted-foreground">Fecha de firma</dt><dd class="text-right">{{ at | date: "d MMM y, HH:mm:ss" }}</dd></div>
        }
        @if (info()?.templateVersion; as v) {
          <div class="flex justify-between gap-4 px-5 py-3"><dt class="text-muted-foreground">Versión del contrato</dt><dd class="text-right">{{ v }}</dd></div>
        }
        @if (store.document()?.sha256; as sha) {
          <div class="px-5 py-3">
            <dt class="text-muted-foreground">Huella del documento revisado (SHA-256)</dt>
            <dd class="mt-1 break-all font-mono text-xs text-foreground/90">{{ sha }}</dd>
          </div>
        }
        @if (store.result()?.signedDocumentSha256; as sha) {
          <div class="px-5 py-3">
            <dt class="text-muted-foreground">Huella del documento firmado y sellado (SHA-256)</dt>
            <dd class="mt-1 break-all font-mono text-xs text-foreground/90">{{ sha }}</dd>
          </div>
        }
      </dl>

      <div class="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-center">
        <button type="button" class="su-btn su-btn-primary" [disabled]="!!store.downloading()" (click)="store.download('signed')">
          @if (store.downloading() === 'signed') { <span class="su-spinner"></span> }
          @else { <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/></svg> }
          Descargar contrato firmado
        </button>
        <button type="button" class="su-btn su-btn-secondary" [disabled]="!!store.downloading()" (click)="store.download('evidence')">
          @if (store.downloading() === 'evidence') { <span class="su-spinner"></span> }
          Certificado de evidencias
        </button>
      </div>
      @if (store.downloadError(); as e) {
        <p class="su-error mt-3" role="alert">{{ e }}</p>
      }

      <p class="mt-8 text-xs text-muted-foreground">
        Guarda estos documentos: el certificado recoge cada paso de la firma y permite comprobar que el contrato no se ha modificado.
      </p>
    </div>
  `,
})
export class SigningDone {
  protected readonly store = inject(ContractSigningStore);
  protected readonly info = this.store.info;
  protected readonly justSigned = computed(() => this.store.result() !== null);
  protected readonly reference = computed(() => this.store.result()?.reference ?? this.info()?.reference ?? null);
  protected readonly signedAt = computed(() => this.store.result()?.signedAt ?? this.info()?.signedAt ?? null);
  protected readonly firstName = computed(() => (this.info()?.signerName ?? '').trim().split(/\s+/)[0] ?? '');
}
