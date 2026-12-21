import { Component, Event, type EventEmitter, h, Prop } from '@stencil/core';

/**
 * A text field with its label: its value is a property, and every change the user types is a `valueChange` event, the
 * binding of Stencil being one-way.
 */
@Component({
  tag: 'ui-text-input',
  styleUrl: '../../../shared/field.css',
  shadow: true
})
export class UiTextInput {
  /**
   * The label above the field.
   */
  @Prop() public label = '';
  /**
   * The text shown while the field is empty.
   */
  @Prop() public placeholder = '';
  /**
   * The value of the field.
   */
  @Prop({ mutable: true }) public value = '';
  /**
   * Every change the user types.
   */
  @Event() public valueChange!: EventEmitter<string>;

  public render() {
    return (
      <label class="ui-field">
        <span class="ui-field__label">{this.label}</span>
        <input class="ui-field__control" type="search" placeholder={this.placeholder} value={this.value} onInput={this._write} />
      </label>
    );
  }

  /**
   * Takes the value the user typed.
   *
   * @param event - The `input` event of the native field.
   */
  private readonly _write = (event: InputEvent): void => {
    this.value = (event.target as HTMLInputElement).value;
    this.valueChange.emit(this.value);
  };
}
