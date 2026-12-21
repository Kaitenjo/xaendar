import { attr, FASTElement, html, observable } from '@microsoft/fast-element';
import styles from '../../../shared/field.css?inline';

/**
 * A text field with its label: its value is a property, and every change the user types is a `value-change` event, the
 * binding of FAST being one-way.
 */
export class UiTextInput extends FASTElement {
  /**
   * The label above the field.
   */
  declare public label: string;
  /**
   * The text shown while the field is empty.
   */
  declare public placeholder: string;
  /**
   * The value of the field.
   */
  declare public value: string;

  public constructor() {
    super();
    this.label = '';
    this.placeholder = '';
    this.value = '';
  }

  /**
   * Takes the value the user typed.
   *
   * @param event - The `input` event of the native field.
   */
  public write(event: Event): void {
    this.value = (event.target as HTMLInputElement).value;
    this.$emit('value-change', this.value);
  }
}

attr(UiTextInput.prototype, 'label');
attr(UiTextInput.prototype, 'placeholder');
observable(UiTextInput.prototype, 'value');
UiTextInput.define({
  name: 'ui-text-input',
  template: html<UiTextInput>`
    <label class="ui-field">
      <span class="ui-field__label">${x => x.label}</span>
      <input class="ui-field__control" type="search" placeholder="${x => x.placeholder}" :value="${x => x.value}" @input="${(x, c) => x.write(c.event)}" />
    </label>
  `,
  styles
});
