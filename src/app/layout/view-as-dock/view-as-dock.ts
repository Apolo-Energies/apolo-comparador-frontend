import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '@apolo-energies/auth';
import { getUserRoles } from '../../core/helpers/auth.utils';
import { BrandModulesService } from '../../core/services/brand-modules.service';
import { CollaboratorScopeService } from '../../core/services/collaborator-scope.service';
import { ViewAsService } from '../../core/services/view-as.service';

type Vista = 'admin' | 'colaborador' | 'marca';

/**
 * Recuadro flotante «Ver como» del Master (aspecto del prototipo estilo-video-oscuro), sobre el
 * «ver como colaborador» real de develop: el token pasa a ser el del usuario elegido y la app recarga.
 * - Administrador: sale de la vista y vuelve a la cuenta del Master.
 * - Colaborador: abre la lista de colaboradores.
 * - Marca blanca: abre la lista de marcas blancas; elegir una abre la vista con la cuenta de su administrador.
 * Cuál está activo se deduce de la cuenta que se está viendo.
 */
@Component({
  selector: 'app-view-as-dock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <div class="vp" role="group" aria-label="Ver el portal como">
        <span class="vp__t">Ver como</span>
        @for (o of opts; track o.id) {
          <button type="button" [class.is-on]="vista() === o.id" [attr.aria-pressed]="vista() === o.id"
                  [disabled]="viewAs.busy()" (click)="elegir(o.id)">{{ o.l }}</button>
        }
        @if (viewing(); as v) { <span class="vp__who" [title]="v.email ?? v.name">{{ v.name }}</span> }
      </div>
    }
  `,
})
export class ViewAsDockComponent {
  private readonly auth = inject(AuthService);
  private readonly brand = inject(BrandModulesService);
  private readonly scope = inject(CollaboratorScopeService);
  readonly viewAs = inject(ViewAsService);

  readonly opts: { id: Vista; l: string }[] = [
    { id: 'admin', l: 'Administrador' },
    { id: 'colaborador', l: 'Colaborador' },
    { id: 'marca', l: 'Marca blanca' },
  ];

  /** Solo el Master; dentro de una vista el token es del colaborador, pero sigue para poder volver. */
  readonly visible = computed(() => this.viewAs.active() || getUserRoles(this.auth.currentUser()).includes('Master'));
  readonly viewing = this.scope.current;
  readonly vista = computed<Vista>(() => !this.viewAs.active() ? 'admin' : this.brand.isBrandOwner() ? 'marca' : 'colaborador');

  constructor() {
    this.brand.isBrandOwner$().pipe(takeUntilDestroyed()).subscribe();
  }

  elegir(v: Vista): void {
    if (v === 'admin') { if (this.viewAs.active()) this.scope.select(null); return; }
    this.scope.openDialog(v === 'marca' ? 'marca' : 'colaborador');
  }
}
