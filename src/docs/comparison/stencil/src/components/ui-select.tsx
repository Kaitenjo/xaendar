import { Component, Event, type EventEmitter, h, Prop } from '@stencil/core';
import type { Option } from '../../../shared/data';

/**
 * A select with its label: its value is a property, and every option the user chooses is a `valueChange` event, the
 * binding of Stencil being one-way.
 */
@Component({
  tag: 'ui-select',
  styleUrl: '../../../shared/field.css',
  shadow: true
})
export class UiSelect {
  /**
   * The label above the select.
   */
  @Prop() public label = '';
  /**
   * The options.
   */
  @Prop() public options: readonly Option[] = [];
  /**
   * The value of the selected option.
   */
  @Prop({ mutable: true }) public value = '';
  /**
   * Every option the user chooses.
   */
  @Event() public valueChange!: EventEmitter<string>;

  public render() {
    return (
      <label class="ui-field">
        <span class="ui-field__label">{this.label}</span>
        <select class="ui-field__control" onChange={this._write}>
          {this.options.map(option => <option key={option.value} value={option.value} selected={option.value === this.value}>{option.label}</option>)}
        </select>
      </label>
    );
  }

  /**
   * Takes the option the user chose.
   *
   * @param event - The `change` event of the native select.
   */
  private readonly _write = (event: Event): void => {
    this.value = (event.target as HTMLSelectElement).value;
    this.valueChange.emit(this.value);
  };
}
