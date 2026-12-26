import { CustomElement, WebComponent } from '@xaendar/core';
import { httpResource } from '@xaendar/http';

/**
 * Waits for an API that takes longer than the server gives a page.
 */
@WebComponent({
  selector: 'waiting-page',
  templateUrl: './waiting-page.xd.component.html'
})
export class WaitingPage extends CustomElement {
  /**
   * The answer, which comes after a minute.
   */
  public readonly answer = httpResource<unknown>(() => 'api/slow', { owner: this });
}
