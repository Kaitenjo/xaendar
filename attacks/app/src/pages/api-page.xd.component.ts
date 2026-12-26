import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { httpResource } from '@xaendar/http';
import { Router } from '@xaendar/router';

/**
 * Shows the answer of the API, which holds markup, the URL asked and the cookies received.
 */
@WebComponent({
  selector: 'api-page',
  templateUrl: './api-page.xd.component.html'
})
export class ApiPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The answer to the request the `path` of the URL names.
   */
  public readonly answer = httpResource<unknown>(() => this.router.query()['path'] ?? `api/echo?q=${encodeURIComponent(this.router.query()['q'] ?? '')}`, { owner: this });
}
