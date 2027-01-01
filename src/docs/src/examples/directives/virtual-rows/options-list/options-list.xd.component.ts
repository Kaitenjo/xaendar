import { CustomElement, WebComponent } from '@xaendar/core';
import { virtualRows } from '@xaendar/directives';
import { signal } from '@xaendar/reactivity';

/**
 * A list of ten thousand options, crossed from the first to the last one with the keys. The option focused is the one chosen.
 */
@WebComponent({
  selector: 'ex-options-list',
  styleUrl: './options-list.css',
  templateUrl: './options-list.xd.component.html'
})
export class OptionsListComponent extends CustomElement {
  /**
   * The options.
   */
  public readonly seats = signal(Array.from({ length: 10_000 }, (_, index) => ({ id: index + 1, name: `Seat ${index + 1}` })));

  /**
   * The options in view: each row is 36 pixels high, as the stylesheet says.
   */
  public readonly rows = virtualRows(() => this.seats(), { size: 36 });

  /**
   * The number of the seat chosen.
   */
  public readonly selected = signal(1);
}
