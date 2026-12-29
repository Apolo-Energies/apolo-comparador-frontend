import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, inject, input } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { FastDischargeStore } from '../../fast-discharge/store/fast-discharge.store';
import { AltaRapidaGasStore } from '../../gas-quixotic-contracts/alta-rapida/store/alta-rapida-gas.store';

export type AltaTipo = 'luz' | 'gas';

interface AltaStep { path: string; label: string; }

/** Rutas base de cada alta: luz va a Energy Expert y gas a Quixotic. */
export const ALTA_BASE: Record<AltaTipo, string> = {
  luz: '/dashboard/fast-discharge',
  gas: '/dashboard/gas/quixotic-contracts/new',
};

const STEPS: Record<AltaTipo, AltaStep[]> = {
  luz: [
    { path: 'data',           label: 'Datos del cliente' },
    { path: 'supply-point',   label: 'Punto de suministro' },
    { path: 'select-product', label: 'Producto y precio' },
    { path: 'documents',      label: 'Documentación' },
    { path: 'review',         label: 'Revisión y envío' },
  ],
  gas: [
    { path: 'cliente',             label: 'Datos del cliente' },
    { path: 'direccion-pago',      label: 'Dirección y pago' },
    { path: 'suministro-contrato', label: 'Punto de suministro' },
    { path: 'producto-activacion', label: 'Producto y activación' },
    { path: 'revision',            label: 'Revisión y envío' },
  ],
};

const PREP: Record<AltaTipo, string[]> = {
  luz: ['DNI del titular, por las dos caras', 'Una factura reciente', 'Si es empresa: CIF y escrituras o poderes'],
  gas: ['Datos del titular', 'CUPS de gas', 'IBAN para la domiciliación'],
};

/**
 * Marco único del alta rápida (luz y gas): a la izquierda, el tipo de suministro y los pasos con lo
 * ya rellenado; a la derecha, el paso actual con su barra de botones fija.
 * Luz y gas van a sistemas distintos y cada uno conserva sus formularios; solo comparten el recorrido.
 * Sin encapsulación: sus estilos (alta-shell.css) cuelgan todos de `.fd-alta` y dan forma a los pasos hijos.
 */
@Component({
  selector: 'app-alta-shell',
  imports: [RouterLink],
  templateUrl: './alta-shell.html',
  styleUrl: './alta-shell.css',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AltaShellComponent {
  readonly tipo = input<AltaTipo>('luz');
  readonly base = ALTA_BASE;

  private readonly router = inject(Router);
  private readonly luz = inject(FastDischargeStore);
  private readonly gas = inject(AltaRapidaGasStore);

  private readonly url = toSignal(
    this.router.events.pipe(filter(e => e instanceof NavigationEnd), map(() => this.router.url)),
    { initialValue: this.router.url },
  );

  readonly steps = computed(() => STEPS[this.tipo()]);
  readonly prep  = computed(() => PREP[this.tipo()]);

  readonly current = computed(() => {
    const seg = this.url().split(/[?#]/)[0].split('/').pop() ?? '';
    return Math.max(0, this.steps().findIndex(s => s.path === seg));
  });

  /** Lo ya rellenado en cada paso, para verlo sin volver atrás. */
  readonly meta = computed<string[]>(() => {
    if (this.tipo() === 'gas') {
      const d = this.gas.draft();
      return [d.fullName, d.billingAddressCityName || d.bankAccountNumber.slice(-4), d.cups, d.productId, ''];
    }
    const p = this.luz.person(), sp = this.luz.supplyPoint(), pr = this.luz.product();
    const n = Object.values(this.luz.documents()).filter(Boolean).length;
    return [
      p ? (p.type === 'Company' ? p.companyName : `${p.name} ${p.surnames}`.trim()) : '',
      sp?.cups ?? '',
      pr ? [pr.productName, pr.tariffCode].filter(Boolean).join(' · ') : '',
      n ? `${n} ${n === 1 ? 'archivo' : 'archivos'}` : '',
      '',
    ];
  });
}
