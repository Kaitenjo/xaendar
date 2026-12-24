import { CustomElement, WebComponent } from '@xaendar/core';
import { debounced, signal, throttled } from '@xaendar/core/signals';

/**
 * The same text read as it is typed, once the typing stops, and at most twice a second.
 */
@WebComponent({
  selector: 'ex-signal-waiting',
  styleUrl: './waiting.css',
  templateUrl: './waiting.xd.component.html'
})
export class SignalWaitingComponent extends CustomElement {
  /**
   * The text of the field.
   */
  public readonly text = signal('');
  /**
   * The text once it has not changed for half a second.
   */
  public readonly settled = debounced(this.text, 500);
  /**
   * The text, at most every half a second.
   */
  public readonly paced = throttled(this.text, 500);

  /**
   * Keeps the text of the field.
   *
   * @param event - The event of the field.
   */
  public type(event: Event): void {
    this.text.set((event.target as HTMLInputElement).value);
  }
}
