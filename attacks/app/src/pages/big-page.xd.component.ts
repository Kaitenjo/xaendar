import { CustomElement, WebComponent } from '@xaendar/core';

/**
 * A page of about 9 MB.
 */
@WebComponent({
  selector: 'big-page',
  templateUrl: './big-page.xd.component.html'
})
export class BigPage extends CustomElement {
  /**
   * The rows.
   */
  public readonly rows = Array.from({ length: 200_000 }, (_, index) => index);
}
