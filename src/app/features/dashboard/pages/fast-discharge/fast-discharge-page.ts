import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { FastDischargeStore } from './store/fast-discharge.store';

interface FdStep { path: string; l: string; }

/**
 * Marco del alta rápida de luz: menú de pasos a la izquierda (con lo ya rellenado debajo
 * de cada paso) y el paso actual a la derecha. La página de elegir luz o gas va sin marco.
 */
@Component({
  selector: 'app-fast-discharge',
  imports: [RouterOutlet, RouterLink],
  templateUrl: './fast-discharge-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FastDischarge {
  private readonly router = inject(Router);
  private readonly store = inject(FastDischargeStore);

  readonly steps: FdStep[] = [
    { path: 'data', l: 'Datos del cliente' },
    { path: 'supply-point', l: 'Punto de suministro' },
    { path: 'select-product', l: 'Producto y precio' },
    { path: 'documents', l: 'Documentación' },
    { path: 'review', l: 'Revisión y envío' },
  ];

  private readonly url = toSignal(this.router.events.pipe(
    filter(e => e instanceof NavigationEnd), map(() => this.router.url), startWith(this.router.url)), { initialValue: this.router.url });

  readonly current = computed(() => {
    const seg = (this.url().split('?')[0].split('/').pop() || '');
    return this.steps.findIndex(s => s.path === seg);
  });
  readonly framed = computed(() => this.current() >= 0);

  /** Lo que ya se ha rellenado en cada paso, para verlo sin volver atrás. */
  meta(i: number): string {
    const p = this.store.person(), sp = this.store.supplyPoint(), pr = this.store.product(), d = this.store.documents();
    switch (i) {
      case 0: return p ? (p.type === 'Company' ? p.companyName : `${p.name} ${p.surnames}`.trim()) : '';
      case 1: return sp?.cups ?? '';
      case 2: return pr ? [pr.productName, pr.tariffCode].filter(Boolean).join(' · ') : '';
      case 3: { const n = Object.values(d).filter(Boolean).length; return n ? `${n} ${n === 1 ? 'archivo' : 'archivos'}` : ''; }
      default: return '';
    }
  }
  done(i: number): boolean { return i < this.current() || !!this.meta(i) && i !== this.current(); }
  /** Se puede volver a un paso anterior; hacia delante solo con el botón de cada paso. */
  canGo(i: number): boolean { return i < this.current(); }
}
