import { ChangeDetectionStrategy, Component, HostListener, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { BrandModulesService } from '../../../../core/services/brand-modules.service';
import { PreciosMbStore } from '../../../../core/pricing/precios-mb.store';
import { Propuesta, TARIFAS, Tarifa, esProvisional, evaluar, filasEnergyExpert, nf } from '../../../../core/pricing/precios-mb';

/**
 * Productos de la marca blanca (21-12-2026): todos los productos de la marca y el botón
 * «Crear producto», que primero pide la tarifa (2.0TD, 3.0TD o 6.1TD) y luego abre el
 * configurador (/dashboard/productos/nuevo). En local los productos son las propuestas
 * guardadas en el navegador (PreciosMbStore).
 */
@Component({
  selector: 'app-brand-products-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './brand-products-page.html',
})
export class BrandProductsPage {
  private readonly brand = inject(BrandModulesService);
  private readonly store = inject(PreciosMbStore);
  private readonly router = inject(Router);
  readonly nf = nf; readonly PS = [0, 1, 2, 3, 4, 5]; readonly TARIFAS = TARIFAS; readonly esProvisional = esProvisional;

  readonly enviado = input<string | undefined>(undefined);
  readonly marca = computed(() => this.brand.config()?.name ?? 'Marca blanca');
  readonly elegir = signal(false);
  readonly abierto = signal<string | null>(null);
  readonly filtro = signal<'todas' | Tarifa>('todas');
  readonly msg = signal('');
  readonly copia = signal('');

  readonly productos = computed(() => this.store.subs()
    .filter(s => s.brand === this.marca())
    .map(s => {
      const evs = s.tiers.map(t => ({ t, ev: evaluar(t.pe, t.pp, s.p) }));
      return {
        s, evs, tarifa: s.tarifa ?? '2.0TD' as Tarifa, nombre: s.nombre || `${s.brand} ${s.tarifa ?? '2.0TD'}`,
        pe: s.fee ? `${s.fee.producto} + ${nf(s.fee.feeE.reduce((a, b) => a + b, 0) / 6, 1)} €/MWh`
          : s.tiers.length === 1 ? `${nf(s.tiers[0].pe, 3)}` : `${nf(Math.min(...s.tiers.map(t => t.pe)), 3)} – ${nf(Math.max(...s.tiers.map(t => t.pe)), 3)}`,
        com: s.fee ? s.fee.com : ((evs.length === 1 ? evs[0] : evs[1])?.ev.com ?? 0),
      };
    })
    .reverse());
  readonly visibles = computed(() => { const f = this.filtro(); return f === 'todas' ? this.productos() : this.productos().filter(p => p.tarifa === f); });
  readonly cuenta = computed(() => {
    const l = this.productos();
    return { total: l.length, ok: l.filter(p => p.s.status === 'aprobada').length, pend: l.filter(p => p.s.status === 'pendiente').length };
  });

  estado(s: Propuesta): string { return s.status === 'aprobada' ? 'Activo' : s.status === 'rechazada' ? 'Rechazado' : 'Pendiente de aprobación'; }
  crear(t: Tarifa): void { this.elegir.set(false); this.router.navigate(['/dashboard/productos/nuevo'], { queryParams: { tarifa: t } }); }
  toggle(id: string): void { this.abierto.set(this.abierto() === id ? null : id); }

  async copiar(s: Propuesta): Promise<void> {
    const txt = filasEnergyExpert(s);
    try { await navigator.clipboard.writeText(txt); this.copia.set(''); this.msg.set('Filas copiadas: péguelas en la hoja ENERGY_EXPERT.'); }
    catch { this.copia.set(txt); this.msg.set('No se pudo copiar: el texto está en el cuadro de abajo.'); }
  }

  @HostListener('document:keydown.escape') cerrar(): void { this.elegir.set(false); }
}
