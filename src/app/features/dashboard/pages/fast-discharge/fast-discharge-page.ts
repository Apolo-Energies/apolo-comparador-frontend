import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AltaShellComponent } from '../altas/alta-shell/alta-shell';

@Component({
  selector: 'app-fast-discharge',
  imports: [RouterOutlet, AltaShellComponent],
  template: `<app-alta-shell tipo="luz"><router-outlet /></app-alta-shell>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FastDischarge {}
