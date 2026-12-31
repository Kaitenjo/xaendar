import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { httpResource, pathSegment } from '@xaendar/http';
import { Router } from '@xaendar/router';

/**
 * Shows the profile of the user the URL names, whatever is written there.
 */
@WebComponent({
  selector: 'member-page',
  templateUrl: './member-page.xd.component.html'
})
export class MemberPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The answer of the API.
   */
  public readonly profile = httpResource<unknown>(() => `api/users/${pathSegment(this.router.query()['id'] ?? '')}/profile`, { owner: this });
}
