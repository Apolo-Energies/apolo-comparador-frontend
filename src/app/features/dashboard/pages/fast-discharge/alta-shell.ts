import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input } from '@angular/core';
import { environment } from '../../../../../environments/environment';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { FastDischargeStore } from './store/fast-discharge.store';
import { AltaRapidaGasStore } from '../gas-quixotic-contracts/alta-rapida/store/alta-rapida-gas.store';

interface AltaStep { path: string; l: string; }

const BASE = { luz: '/dashboard/fast-discharge', gas: '/dashboard/gas/quixotic-contracts/new' } as const;

/**
 * Marco único del alta rápida (luz y gas): a la izquierda se elige el suministro y se ven los pasos
 * con lo ya rellenado; a la derecha va el paso actual. Luz y gas van a sistemas distintos, por eso
 * cada uno conserva sus formularios, pero el recorrido y el aspecto son los mismos.
 */
@Component({
  selector: 'app-alta-shell',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
  <div class="fd">
    <aside class="fd-rail" aria-label="Pasos del alta">
      <div class="fd-rail__h">
        <p class="fd-rail__t">Alta rápida</p>
        <div class="fd-seg fd-seg--full" role="radiogroup" aria-label="Suministro">
          <a role="radio" [attr.aria-checked]="tipo() === 'luz'" [class.is-on]="tipo() === 'luz'" [routerLink]="base.luz + '/data'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/></svg>Luz</a>
          <a role="radio" [attr.aria-checked]="tipo() === 'gas'" [class.is-on]="tipo() === 'gas'" [routerLink]="base.gas + '/cliente'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22c4 0 7-2.8 7-6.8 0-3.6-2.4-6.2-4.4-8.2-.4 2.2-1.6 3.6-2.9 4.2C11.8 7.6 10.5 4.6 8.4 2 8.6 6 5 8.9 5 15.2 5 19.2 8 22 12 22z"/><path d="M12 22c-1.7 0-3-1.2-3-2.9 0-2 1.6-3.1 3-4.6 1.4 1.5 3 2.6 3 4.6 0 1.7-1.3 2.9-3 2.9z"/></svg>Gas</a>
        </div>
      </div>
      @if (tipo() === 'luz') {
        <div class="fs-ver">
          <span class="fd-k">Versión</span>
          <div class="fd-seg" role="radiogroup" aria-label="Versión del alta">
            <a role="radio" aria-checked="true" class="is-on" [routerLink]="base.luz + '/data'">Actual</a>
            <a role="radio" aria-checked="false" [routerLink]="base.luz + '/simple'">Simplificada</a>
          </div>
        </div>
      }
      <ol class="fd-steps">
        @for (s of steps(); track s.path; let i = $index) {
          <li [class.is-on]="i === current()" [class.is-done]="i < current()">
            @if (i < current() || (preview && i !== current())) {
              <a [routerLink]="base[tipo()] + '/' + s.path">
                @if (i < current()) { <i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg></i> } @else { <i aria-hidden="true">{{ i + 1 }}</i> }
                <span><b>{{ s.l }}</b>@if (meta(i)) { <small>{{ meta(i) }}</small> }</span>
              </a>
            } @else {
              <div [attr.aria-current]="i === current() ? 'step' : null">
                <i aria-hidden="true">{{ i + 1 }}</i>
                <span><b>{{ s.l }}</b>@if (meta(i)) { <small>{{ meta(i) }}</small> }</span>
              </div>
            }
          </li>
        }
      </ol>
      @if (preview) { <p class="fd-preview">Vista previa: Continuar avanza sin comprobar los datos, puedes abrir cualquier paso y el envío final está desactivado.</p> }
      <div class="fd-rail__f">
        <p class="fd-k">Tenga a mano</p>
        <ul>
          @for (t of prep(); track t) { <li>{{ t }}</li> }
        </ul>
      </div>
    </aside>
    <section class="fd-main"><ng-content /></section>
  </div>`,
})
export class AltaShellComponent {
  readonly tipo = input<'luz' | 'gas'>('luz');
  readonly base = BASE;
  private readonly router = inject(Router);
  private readonly luz = inject(FastDischargeStore);
  private readonly gas = inject(AltaRapidaGasStore);

  /** Solo en la copia local: Continuar avanza sin validar y cualquier paso se puede abrir, para ver todas las pantallas. */
  readonly preview = !environment.production;

  constructor() {
    if (!this.preview) return;
    // Se captura el clic en Continuar antes que el del paso: no se valida ni se guarda nada.
    // En el último paso tampoco se envía: en vista previa el alta nunca sale de aquí.
    const host: HTMLElement = inject(ElementRef).nativeElement;
    const skip = (e: Event) => {
      const t = e.target as HTMLElement;
      const btn = e.type === 'submit' ? t : t.closest?.('.fd-foot .fd-btn--pri');
      if (!btn) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const next = this.steps()[this.current() + 1];
      if (next) this.router.navigateByUrl(this.base[this.tipo()] + '/' + next.path);
    };
    host.addEventListener('click', skip, true);
    host.addEventListener('submit', skip, true);
    // Algunos pasos de luz vuelven al inicio si no hay cliente: se pone uno de ejemplo.
    if (this.tipo() === 'luz' && !this.luz.person()) this.seedLuz();
  }

  private seedLuz(): void {
    const st: any = this.luz;
    st.setPerson?.({ type: 'Individual', dni: '12345678Z', name: 'Ana', apellido1: 'Prueba', apellido2: '', surnames: 'Prueba', address_1: 'Calle de Prueba 1', address_2: '', cp: '46023', idProvincia: 46, idPoblacion: 1, townName: 'Valencia', email: 'prueba@example.com', bank_account: 'ES9121000418450200051332', bic: 'CAIXESBBXXX', nombreTitular: 'Ana Prueba', otroFirmante: false, phone: '+34612345678' });
    st.setSupplyPoint?.({ cups: 'ES0021000000000000AA0F', address: 'Calle de Prueba 1', cnae: '9820', province: 'Valencia', city: 'Valencia', zipCode: '46023', tariffType: '2.0TD', idProvincia: 46, idPoblacion: 1, p1: 3.45, p2: 3.45, p3: 0, p4: 0, p5: 0, p6: 0 });
  }

  private readonly url = toSignal(this.router.events.pipe(
    filter(e => e instanceof NavigationEnd), map(() => this.router.url), startWith(this.router.url)), { initialValue: this.router.url });

  readonly steps = computed<AltaStep[]>(() => this.tipo() === 'luz'
    ? [{ path: 'data', l: 'Datos del cliente' }, { path: 'supply-point', l: 'Punto de suministro' }, { path: 'select-product', l: 'Producto y precio' }, { path: 'documents', l: 'Documentación' }, { path: 'review', l: 'Revisión y envío' }]
    : [{ path: 'cliente', l: 'Datos del cliente' }, { path: 'direccion-pago', l: 'Dirección y pago' }, { path: 'suministro-contrato', l: 'Punto de suministro' }, { path: 'producto-activacion', l: 'Producto y activación' }, { path: 'revision', l: 'Revisión y envío' }]);

  readonly current = computed(() => {
    const seg = this.url().split('?')[0].split('/').pop() || '';
    return Math.max(0, this.steps().findIndex(s => s.path === seg));
  });

  readonly prep = computed(() => this.tipo() === 'luz'
    ? ['DNI del titular, por las dos caras', 'Una factura reciente', 'Si es empresa: CIF y escrituras o poderes']
    : ['Datos del titular', 'CUPS de gas', 'IBAN para la domiciliación']);

  /** Lo ya rellenado en cada paso, para verlo sin volver atrás. */
  meta(i: number): string {
    if (this.tipo() === 'gas') {
      const d = this.gas.draft();
      return [d.fullName, d.billingAddressCityName || d.bankAccountNumber.slice(-4), d.cups, d.productId, ''][i] ?? '';
    }
    const p = this.luz.person(), sp = this.luz.supplyPoint(), pr = this.luz.product(), docs = this.luz.documents();
    switch (i) {
      case 0: return p ? (p.type === 'Company' ? p.companyName : `${p.name} ${p.surnames}`.trim()) : '';
      case 1: return sp?.cups ?? '';
      case 2: return pr ? [pr.productName, pr.tariffCode].filter(Boolean).join(' · ') : '';
      case 3: { const n = Object.values(docs).filter(Boolean).length; return n ? `${n} ${n === 1 ? 'archivo' : 'archivos'}` : ''; }
      default: return '';
    }
  }
}
