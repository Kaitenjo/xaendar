import { CustomElement, Event, Property, WebComponent, type InputSignal, type Output } from '@xaendar/core';

/** A list of items. */
@WebComponent({
  selector: 'ui-list',
  styleUrl: './list.xd.component.css',
  templateUrl: './list.xd.component.html'
})
export class ListComponent<Item> extends CustomElement {
  /** The items. */
  @Property<InputSignal<Item[]>>([])
  public accessor items!: InputSignal<Item[]>;

  /** An item was picked. */
  @Event()
  public accessor itemPicked!: Output<Item>;
}
