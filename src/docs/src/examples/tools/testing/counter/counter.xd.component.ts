import type { Output } from '@xaendar/core';
import { CustomElement, Event, Property, WebComponent } from '@xaendar/core';
import type { InputSignal } from '@xaendar/core/signals';
import { computed, signal } from '@xaendar/core/signals';

/**
 * Counts the clicks of its button from the start it is given, and tells its parent each new count.
 */
@WebComponent({
  selector: 'ex-counter',
  templateUrl: './counter.xd.component.html'
})
export class CounterComponent extends CustomElement {
  /**
   * The count before any click.
   */
  @Property(0)
  public accessor start!: InputSignal<number>;
  /**
   * Tells the new count, carried by the detail of the event.
   */
  @Event()
  public accessor changed!: Output<number>;
  /**
   * The count shown: the start, plus the clicks.
   */
  public readonly count = computed(() => this.start() + this._clicks());
  /**
   * The clicks of the button.
   */
  private readonly _clicks = signal(0);

  /**
   * Counts a click, and dispatches the new count.
   */
  public increment(): void {
    this._clicks.update(clicks => clicks + 1);
    this.changed.dispatch(this.count());
  }
}
