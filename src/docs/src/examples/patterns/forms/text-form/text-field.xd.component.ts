import { CustomElement, Model, Query, WebComponent, type ModelSignal, type QuerySignal } from '@xaendar/core';
import { FormAssociatedDirective } from '@xaendar/forms';

/**
 * A text field taking part in the form holding it. The directive gives its `<input>` the name, the description and the
 * invalid state the screen readers read, and submits the form on Enter in it. The component exposes the two texts, inputs
 * of the directive, and shows them too.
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
   * The native field.
   */
  @Query('input')
  public accessor input!: QuerySignal<HTMLInputElement | null>;
  /**
   * The bridge with the form, a host directive.
   */
  public readonly control = this.hostDirectives.get(FormAssociatedDirective)!;

  /**
   * Gives the form the text, and the native field the one written by the code, as the reset of the form does.
   */
  public onInit(): void {
    this.control.setValue(this.value);
    this.effect(() => {
      const input = this.input();
      const value = this.value();
      if (input && input.value !== value) {
        input.value = value;
      }
    });
  }

  /**
   * Takes the text the user types: the `input` of the native field then reaches the page by itself.
   *
   * @param event - The `input` event of the native field.
   */
  public write(event: Event): void {
    this.value.set((event.target as HTMLInputElement).value);
  }

  /**
   * Tells the page of the change, whose event stops at the shadow root.
   */
  public tellChange(): void {
    this.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
