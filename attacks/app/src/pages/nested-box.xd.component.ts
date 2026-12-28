import { CustomElement, Property, WebComponent, type InputSignal } from '@xaendar/core';

/**
 * A component holding itself, as deep as its value.
 */
@WebComponent({
  selector: 'nested-box',
  templateUrl: './nested-box.xd.component.html'
})
export class NestedBox extends CustomElement {
  /**
   * How many components are left to nest.
   */
  @Property()
  public accessor depth!: InputSignal<number>;
}
