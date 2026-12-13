import { attr, FASTElement, html, observable, repeat } from '@microsoft/fast-element';
import type { Option } from '../../../shared/data';
import styles from '../../../shared/field.css?inline';

/**
 * A select with its label: its value is a property, and every option the user chooses is a `value-change` event, the
 * binding of FAST being one-way.
 */
export class UiSelect extends FASTElement {
  /**
   * The label above the select.
   */
  declare public label: string;
  /**
   * The options.
   */
  declare public options: readonly Option[];
  /**
   * The value of the selected option.
   */
  declare public value: string;

  public constructor() {
    super();
    this.label = '';
    this.options = [];
    this.value = '';
  }

  /**
   * Takes the option the user chose.
   *
   * @param event - The `change` event of the native select.
   */
  public write(event: Event): void {
    this.value = (event.target as HTMLSelectElement).value;
    this.$emit('value-change', this.value);
  }
}

attr(UiSelect.prototype, 'label');
observable(UiSelect.prototype, 'options');
observable(UiSelect.prototype, 'value');
UiSelect.define({
  name: 'ui-select',
  template: html<UiSelect>`
    <label class="ui-field">
      <span class="ui-field__label">${x => x.label}</span>
      <select class="ui-field__control" :value="${x => x.value}" @change="${(x, c) => x.write(c.event)}">
        ${repeat(x => x.options, html<Option>`<option value="${x => x.value}">${x => x.label}</option>`)}
      </select>
    </label>
  `,
  styles
});
