import { ChangeDetectionStrategy, Component, output } from '@angular/core';

/** Pestaña «Asistente» de Soporte: aviso de «Próximamente» con accesos a ticket y ayuda. */
@Component({
  selector: 'app-support-assistant',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './support-assistant.html',
  styleUrl: './support-assistant.css',
})
export class SupportAssistantComponent {
  /** Pide abrir la pestaña de ticket. */
  readonly ticket = output<void>();
  /** Pide volver a la ayuda. */
  readonly help = output<void>();
}
