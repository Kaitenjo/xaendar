import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/core/signals';

/**
 * Resets two fields from the same signal: one binds the value attribute, the other sets the value property.
 */
@WebComponent({
  selector: 'ex-value-attribute',
  styleUrl: './value-attribute.css',
  templateUrl: './value-attribute.xd.component.html'
})
export class ValueAttributeComponent extends CustomElement {
  /**
   * The text of the fields.
   */
  public readonly text = signal('Edit me');

  /**
   * Keeps the value property of the second field in sync with the signal.
   */
  public afterRender(): void {
    const field = this.shadowRoot!.querySelector<HTMLInputElement>('.by-property')!;
    this.effect(() => {
      field.value = this.text();
    });
  }

  /**
   * Stores what the user types.
   *
   * @param event - The input event of a field.
   */
  public onInput(event: Event): void {
    this.text.set((event.target as HTMLInputElement).value);
  }

  /**
   * Resets the text.
   */
  public reset(): void {
    this.text.set('');
  }
}
