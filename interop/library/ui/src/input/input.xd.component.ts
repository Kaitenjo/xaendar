import { CustomElement, Event, Model, Property, WebComponent, type InputSignal, type ModelSignal, type Output } from '@xaendar/core';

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

  /** The text the user writes, with the name of a native event. */
  @Event()
  public accessor input!: Output<string>;

  /** @internal */
  public touch(): void {}

  /** @internal */
  public write(event: globalThis.Event): void {
    // The native event leaves the shadow root: the listeners of the output would receive it too
    event.stopPropagation();
    this.value.set((event.target as HTMLInputElement).value);
    this.input.dispatch(this.value());
  }
}
