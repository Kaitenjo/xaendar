import { CustomElement, Model, Property, WebComponent } from '@xaendar/core';
import { InputSignal, ModelSignal } from '@xaendar/core/signals';

/**
 * A text field rendering its `<input>` in its shadow root, which `@@focusTrap` reaches while a selector of the page
 * would not.
 */
@WebComponent({
  selector: 'ex-focus-field',
  styleUrl: './focus-field.css',
  templateUrl: './focus-field.xd.component.html'
})
export class FocusFieldComponent extends CustomElement {
  /**
   * The label of the field.
   */
  @Property('')
  public accessor label!: InputSignal<string>;
  /**
   * The text written, bound two-way by the parent.
   */
  @Model('')
  public accessor value!: ModelSignal<string>;
}
