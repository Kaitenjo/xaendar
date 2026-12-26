import { CustomElement, WebComponent } from '@xaendar/core';
import { httpResource } from '@xaendar/http';

/**
 * Asks an API that sends the request to another site, with a cookie and a token.
 */
@WebComponent({
  selector: 'leaving-page',
  templateUrl: './leaving-page.xd.component.html'
})
export class LeavingPage extends CustomElement {
  /**
   * The answer to the request, which the API redirects.
   */
  public readonly answer = httpResource<unknown>(() => ({ url: 'api/leave', credentials: 'include', headers: { authorization: 'Bearer token' } }), { owner: this });
}
