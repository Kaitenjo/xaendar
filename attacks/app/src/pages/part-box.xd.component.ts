import { CustomElement, type InputSignal, Property, WebComponent } from '@xaendar/core';
import { resource } from '@xaendar/reactivity';

/**
 * A part of a page, sent once its data arrived.
 */
@WebComponent({
  selector: 'part-box',
  templateUrl: './part-box.xd.component.html'
})
export class PartBox extends CustomElement {
  /**
   * The number of the part.
   */
  @Property()
  public accessor number!: InputSignal<number>;

  /**
   * The data, a little later for each part.
   */
  public readonly answer = resource(() => this.number(), async ({ params }) => {
    await new Promise(resolve => setTimeout(resolve, 20 + params % 50 * 10));
    return params;
  }, {
    owner: this,
    key: number => `part-${number}`,
    stream: true
  });
}
