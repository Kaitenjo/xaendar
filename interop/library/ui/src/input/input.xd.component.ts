import { CustomElement, Model, Property, WebComponent } from '@xaendar/core';
import type { InputSignal, ModelSignal } from '@xaendar/core/signals';

/** A text field. */
@WebComponent({
  selector: 'ui-input',
  styleUrl: './input.xd.component.css',
  templateUrl: './input.xd.component.html'
})
export class InputComponent extends CustomElement {
  /** The text. */
  @Model('')
  public accessor value!: ModelSignal<string>;

  /** Whether the field refuses the user. */
  @Property(false)
  public accessor disabled!: InputSignal<boolean>;

  /** @internal */
  public touch(): void {}

  /** @internal */
  public write(event: globalThis.Event): void {
    this.value.set((event.target as HTMLInputElement).value);
  }
}
