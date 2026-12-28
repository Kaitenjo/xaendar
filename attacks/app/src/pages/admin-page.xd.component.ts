import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * A page only the visitors with a `user` cookie may see.
 */
@WebComponent({
  selector: 'admin-page',
  templateUrl: './admin-page.xd.component.html'
})
export class AdminPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The user the server or the browser loaded for the page.
   */
  public readonly user = computed(() => String(this.router.preloaded()['user']));
}
