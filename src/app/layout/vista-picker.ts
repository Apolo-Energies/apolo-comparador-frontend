import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AuthService } from '@apolo-energies/auth';
import { getRealUserRoles } from '../core/helpers/auth.utils';
import { MARCAS_LOCALES, setVistaPrueba, vistaMarca, vistaPrueba, VistaPrueba } from '../core/helpers/vista-prueba';
import { BrandService } from '../core/services/brand.service';
import { BrandSummary } from '../core/models/brand.model';

/**
 * Botones flotantes para que el Master vea el portal como Administrador, Colaborador o
 * Marca blanca (ver vista-prueba.ts). Solo se pintan si el usuario real es Master.
 */
@Component({
  selector: 'app-vista-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <div class="vp" role="group" aria-label="Ver el portal como">
        <span class="vp__t">Ver como</span>
        @for (o of opts; track o.id) {
          <button type="button" [class.is-on]="vista === o.id" [attr.aria-pressed]="vista === o.id" (click)="elegir(o.id)">{{ o.l }}</button>
        }
        @if (vista === 'marca' && marcas().length) {
          <select aria-label="Marca blanca" (change)="elegirMarca($any($event.target).value)">
            @for (b of marcas(); track b.id) { <option [value]="b.slug" [selected]="b.slug === marcaActual()">{{ b.name }}</option> }
          </select>
        }
      </div>
    }
  `,
})
export class VistaPickerComponent {
  private readonly auth = inject(AuthService);
  private readonly brands = inject(BrandService);

  readonly vista = vistaPrueba();
  readonly opts: { id: VistaPrueba; l: string }[] = [
    { id: 'admin', l: 'Administrador' },
    { id: 'colaborador', l: 'Colaborador' },
    { id: 'marca', l: 'Marca blanca' },
  ];
  readonly visible = computed(() => getRealUserRoles(this.auth.currentUser()).includes('Master'));
  readonly marcas = signal<BrandSummary[]>([]);
  readonly marcaActual = computed(() => {
    const bs = this.marcas(); const s = vistaMarca();
    return (bs.find(b => b.slug === s) ?? bs.find(b => b.isActive) ?? bs[0])?.slug ?? '';
  });

  constructor() {
    if (this.vista === 'marca') this.brands.list().subscribe({ next: bs => this.marcas.set(bs?.length ? bs : MARCAS_LOCALES), error: () => this.marcas.set(MARCAS_LOCALES) });
  }

  elegir(v: VistaPrueba): void { if (v !== this.vista) setVistaPrueba(v); }
  elegirMarca(slug: string): void { setVistaPrueba('marca', slug); }
}
