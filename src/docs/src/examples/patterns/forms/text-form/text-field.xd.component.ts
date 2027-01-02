import { CustomElement, Model, WebComponent, type ModelSignal } from '@xaendar/core';
import { FormAssociatedDirective } from '@xaendar/forms';

/**
 * A text field taking part in the form holding it. `@@fieldValue` keeps its `<input>` and the text on the same value; the
 * host directive gives that `<input>` the name, the description and the invalid state the screen readers read, and submits
 * the form on Enter in it. The component exposes the two texts, inputs of the directive, and shows them too.
 */
@WebComponent({
  selector: 'ex-text-field',
  hostDirectives: [{ directive: FormAssociatedDirective, properties: ['aria-label', 'aria-description'] }],
  shadowRoot: { delegatesFocus: true },
  styleUrl: './text-field.css',
  templateUrl: './text-field.xd.component.html'
})
export class TextFieldComponent extends CustomElement {
  /**
   * The text.
   */
  @Model('')
  public accessor value!: ModelSignal<string>;
  /**
   * The bridge with the form, a host directive.
   */
  public readonly control = this.hostDirectives.get(FormAssociatedDirective)!;

  /**
   * Gives the form the text.
   */
  public onInit(): void {
    this.control.setValue(this.value);
  }

  /**
   * Tells the page of the change, whose event stops at the shadow root.
   */
  public tellChange(): void {
    this.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
