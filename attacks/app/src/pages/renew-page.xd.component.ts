import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { httpResource } from '@xaendar/http';
import { Router } from '@xaendar/router';

/**
 * The error of every page that fails, the same object, as the one a module keeps.
 */
const FAILURE = new Error('shared by every page');

/**
 * Fails, or never ends, once the guard of its route had the API renew the session of the visitor.
 */
@WebComponent({
  selector: 'renew-page',
  templateUrl: './renew-page.xd.component.html'
})
export class RenewPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * An answer that comes after the time of the page.
   */
  public readonly late = httpResource<unknown>(() => this.router.params()['how'] === 'slow' ? 'api/slow' : undefined, { owner: this });

  /**
   * Fails when the URL says so.
   *
   * @returns The text of the page.
   * @throws The error every page shares.
   */
  public finish(): string {
    const how = this.router.params()['how'];
    if (how === 'throw' || how === 'guest') {
      throw FAILURE;
    }

    return 'renewed';
  }
}
