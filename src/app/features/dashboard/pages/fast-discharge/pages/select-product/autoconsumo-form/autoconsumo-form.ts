import { ChangeDetectionStrategy, Component, Signal, computed, input, output, signal } from '@angular/core';
import { EnergyExpertCatalogs } from '../../../../../../../core/models/energy-expert-catalogs.model';
import { AUTOCONSUMO_STEPS, AutoconsumoFormValue, EMPTY_AUTOCONSUMO_FORM, toSelectOptions } from './autoconsumo-form.helpers';

type SelectOption = { value: string; label: string };

interface AcField {
  key: keyof AutoconsumoFormValue;
  label: string;
  /** Si tiene opciones se pinta como desplegable; si no, como campo de texto. */
  options?: Signal<SelectOption[]>;
  type?: 'text' | 'email';
}

/** Recuadro del paso: filas de campos con su número de columnas (como en el prototipo). */
interface AcBox { rows: { cols: number; fields: AcField[] }[]; }

/**
 * Formulario de datos de Autoconsumo (generación, titular de la instalación,
 * coordenadas UTM) que se muestra cuando el colaborador activa el switch
 * "Autoconsumo" en select-product. Partido en pasos (AUTOCONSUMO_STEPS) para
 * no mostrar los ~25 campos de una sola vez. Sin botón de "guardar" propio —
 * el valor se emite en vivo con cada cambio de campo; el único "Continuar"
 * que avanza el wizard completo (fast-discharge) es el de la página
 * select-product, los de acá solo mueven el paso interno. Los desplegables
 * salen de GET /energy-expert/catalogs (EnergyExpertCatalogsService, ya
 * pedido por el padre); si un catálogo todavía no se pobló en el backend
 * (antes de la primera alta real), el select correspondiente queda vacío.
 */
@Component({
  selector: 'app-fd-autoconsumo-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './autoconsumo-form.html',
  styleUrl: './autoconsumo-form.css',
  host: { style: 'display: contents' },
})
export class AutoconsumoFormComponent {
  readonly catalogs = input<EnergyExpertCatalogs | null>(null);
  readonly valueChange = output<AutoconsumoFormValue>();

  readonly steps       = AUTOCONSUMO_STEPS;
  readonly currentStep = signal(0);
  readonly isFirstStep = computed(() => this.currentStep() === 0);
  readonly isLastStep  = computed(() => this.currentStep() === this.steps.length - 1);

  readonly value = signal<AutoconsumoFormValue>({ ...EMPTY_AUTOCONSUMO_FORM });

  private opts(pick: (c: EnergyExpertCatalogs) => Parameters<typeof toSelectOptions>[0]): Signal<SelectOption[]> {
    return computed(() => { const c = this.catalogs(); return toSelectOptions(c ? pick(c) : null); });
  }

  /** Recuadros de cada paso, en el mismo orden que AUTOCONSUMO_STEPS. El título va sobre el primero. */
  readonly boxes: AcBox[][] = [
    [
      { rows: [{ cols: 2, fields: [
        { key: 'tipoAutoconsumoAnterior', label: 'Tipo Autoconsumo (Anterior)', options: this.opts(c => c.tipoAutoconsumo2) },
        { key: 'tipoCupsAutoconsumo',     label: 'Tipo CUPS Autoconsumo',       options: this.opts(c => c.tipoAutoconsumoCUPS) },
      ] }] },
      { rows: [{ cols: 4, fields: [
        { key: 'cau',             label: 'CAU' },
        { key: 'tipoAutoconsumo', label: 'Tipo Autoconsumo', options: this.opts(c => c.tipoAutoconsumo) },
        { key: 'compensacion',    label: 'Compensación',     options: this.opts(c => c.tipoAutoconsumoCompensacion) },
        { key: 'colectivo',       label: 'Colectivo',        options: this.opts(c => c.tipoAutoconsumoColectivo) },
      ] }] },
      { rows: [
        { cols: 4, fields: [
          { key: 'cil',             label: 'CIL' },
          { key: 'potInstalada',    label: 'Pot. Instalada' },
          { key: 'refCatastral',    label: 'Ref. Catastral' },
          { key: 'tipoInstalacion', label: 'Tipo Instalación', options: this.opts(c => c.tipoInstalacionGeneracion) },
        ] },
        { cols: 3, fields: [
          { key: 'esquemaMedida', label: 'Esquema Medida', options: this.opts(c => c.esquemaMedidaGeneracion) },
          { key: 'ssaa',          label: 'SSAA',           options: this.opts(c => c.serviciosAuxiliaresGeneracion) },
          { key: 'unicoContrato', label: 'Único Contrato', options: this.opts(c => c.unicoContratoGeneracion) },
        ] },
      ] },
    ],
    [
      { rows: [{ cols: 4, fields: [
        { key: 'xUtm', label: 'X UTM' }, { key: 'yUtm', label: 'Y UTM' }, { key: 'husoUtm', label: 'Huso UTM' }, { key: 'bandaUtm', label: 'Banda UTM' },
      ] }] },
    ],
    [
      { rows: [
        { cols: 3, fields: [
          { key: 'tipoDocumentacion', label: 'Tipo Documentación', options: this.opts(c => c.tipoDocTitularGeneracion) },
          { key: 'numDocumento',      label: 'Num. Documento' },
          { key: 'razonSocial',       label: 'Razón Social' },
        ] },
        { cols: 4, fields: [
          { key: 'nombre', label: 'Nombre' }, { key: 'apellido1', label: '1º Apellido' }, { key: 'apellido2', label: '2º Apellido' }, { key: 'telefono', label: 'Teléfono' },
        ] },
        { cols: 1, fields: [{ key: 'email', label: 'Email', type: 'email' }] },
      ] },
    ],
    [
      { rows: [{ cols: 2, fields: [
        { key: 'tipoDocumento1', label: 'Tipo Documento 1' }, { key: 'urlDocumento1', label: 'Url Documento 1' },
      ] }] },
    ],
  ];

  set(key: keyof AutoconsumoFormValue, v: string): void {
    this.value.update(cur => ({ ...cur, [key]: v }));
    this.valueChange.emit(this.value());
  }

  nextStep(): void {
    if (!this.isLastStep()) this.currentStep.update(s => s + 1);
  }

  prevStep(): void {
    if (!this.isFirstStep()) this.currentStep.update(s => s - 1);
  }
}
