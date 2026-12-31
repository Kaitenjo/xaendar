import { CustomElement, type InputSignal, Property, WebComponent } from '@xaendar/core';

/**
 * Shows the HTML of a user, and stays as the server wrote it.
 */
@WebComponent({
  selector: 'still-box',
  templateUrl: './still-box.xd.component.html',
  ssr: { hydrate: 'never' }
})
export class StillBox extends CustomElement {
  /**
   * The HTML.
   */
  @Property()
  public accessor html!: InputSignal<string>;
}
