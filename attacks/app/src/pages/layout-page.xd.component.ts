import { CustomElement, WebComponent } from '@xaendar/core';
import { httpResource } from '@xaendar/http';

/**
 * Shows the visitor around the page of its child route.
 */
@WebComponent({
  selector: 'layout-page',
  templateUrl: './layout-page.xd.component.html'
})
export class LayoutPage extends CustomElement {
  /**
   * The answer to the request for the visitor.
   */
  public readonly answer = httpResource<unknown>(() => 'api/me', { owner: this });
}
