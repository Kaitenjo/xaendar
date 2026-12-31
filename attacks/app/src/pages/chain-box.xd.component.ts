import { CustomElement, Property, WebComponent, type InputSignal } from '@xaendar/core';
import { resource } from '@xaendar/reactivity';

/**
 * A component holding itself once its data came.
 */
@WebComponent({
  selector: 'chain-box',
  templateUrl: './chain-box.xd.component.html'
})
export class ChainBox extends CustomElement {
  /**
   * How many components are left to nest.
   */
  @Property()
  public accessor depth!: InputSignal<number>;

  /**
   * The data of this one.
   */
  public readonly left = resource(() => this.depth(), async ({ params }) => {
    await new Promise(resolve => setTimeout(resolve, 1));
    return `left ${params}`;
  }, { owner: this });
}
