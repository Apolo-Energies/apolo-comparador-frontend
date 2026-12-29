import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AltaShellComponent } from '../../altas/alta-shell/alta-shell';

@Component({
  selector: 'app-alta-rapida-gas',
  imports: [RouterOutlet, AltaShellComponent],
  template: `<app-alta-shell tipo="gas"><router-outlet /></app-alta-shell>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AltaRapidaGas {}
