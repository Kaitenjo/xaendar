import { CustomElement, WebComponent } from '@xaendar/core';
import { httpResource } from '@xaendar/http';

/**
 * Shows the answer of the API in a part of the page the server sends later.
 */
@WebComponent({
  selector: 'late-page',
  templateUrl: './late-page.xd.component.html'
})
export class LatePage extends CustomElement {
  /**
   * The answer to the request for the visitor.
   */
  public readonly answer = httpResource<unknown>(() => 'api/me', { owner: this, stream: true });
}
