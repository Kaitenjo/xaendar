import { CustomElement, Property, WebComponent, type InputSignal } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed, signal } from '@xaendar/reactivity';
import type { ValuePath } from '../../../../src/types/panel-message.type';
import type { ValueView } from '../../../../src/types/value-view.type';
import { PanelStore } from '../../core/panel-store/panel-store';
import { readEdit, toValueRows, type ValueRow } from '../../core/value-rows/value-rows';

/**
 * A value of the application with its name: its members open under it, a signal is written in its place.
 */
@WebComponent({
  selector: 'xdt-value',
  styleUrl: './xdt-value.xd.component.css',
  templateUrl: './xdt-value.xd.component.html'
})
export class XdtValueComponent extends CustomElement {
  /**
   * What the panel knows of the application.
   */
  @Inject(PanelStore)
  public accessor store!: PanelStore;
  /**
   * The name of the value.
   */
  @Property.required()
  public accessor name!: InputSignal<string>;
  /**
   * The value.
   */
  @Property.required()
  public accessor value!: InputSignal<ValueView>;
  /**
   * Its place, for the agent.
   */
  @Property.required()
  public accessor path!: InputSignal<ValuePath>;
  /**
   * The value as JSON, `undefined` when it cannot be written.
   */
  @Property<InputSignal<string | undefined>>(undefined)
  public accessor json!: InputSignal<string | undefined>;
  /**
   * The value and the members shown.
   */
  public readonly rows = computed(() => toValueRows(this.name(), this.value(), this.path()));
  /**
   * The JSON the user started writing from, `undefined` when not writing: the field keeps the text of the user while the
   * application changes the value.
   */
  public readonly editing = signal<string | undefined>(undefined);
  /**
   * Whether what the user wrote is no value.
   */
  public readonly invalid = signal(false);

  /**
   * Shows or hides the members of a value.
   *
   * @param row - The value.
   */
  public toggle(row: ValueRow): void {
    if (row.value.expandable) {
      this.store.send({ type: 'expand', path: row.path, open: !row.open });
    }
  }

  /**
   * Logs a value in the console of the page.
   *
   * @param row - The value.
   */
  public log(row: ValueRow): void {
    this.store.send({ type: 'log', path: row.path });
  }

  /**
   * Starts writing the value; a boolean is written at once.
   */
  public edit(): void {
    const json = this.json();
    if (json === 'true' || json === 'false') {
      this.store.send({ type: 'write', path: this.path(), json: String(json === 'false') });
      return;
    }

    this.invalid.set(false);
    this.editing.set(json);
    queueMicrotask(() => this.shadowRoot?.querySelector('input')?.select());
  }

  /**
   * Writes the value, unless the text is none or was left as it was: a signal holding an object would get a copy of it.
   *
   * @param event - The event of the field.
   */
  public commit(event: Event): void {
    // The field removed by Escape loses the focus too
    const started = this.editing();
    if (started === undefined) {
      return;
    }

    const edit = readEdit((event.target as HTMLInputElement).value);
    this.invalid.set(!edit);
    if (edit) {
      this.editing.set(undefined);
      if (edit.json !== started) {
        this.store.send({ type: 'write', path: this.path(), ...edit });
      }
    }
  }

  /**
   * Leaves the value as it is.
   */
  public cancel(): void {
    this.editing.set(undefined);
  }
}
