import { CustomElement, Property, WebComponent, type InputSignal } from '@xaendar/core';

/**
 * A component given hostile text through an input.
 */
@WebComponent({
  selector: 'child-box',
  templateUrl: './child-box.xd.component.html'
})
export class ChildBox extends CustomElement {
  /**
   * The text.
   */
  @Property()
  public accessor text!: InputSignal<string>;
}
