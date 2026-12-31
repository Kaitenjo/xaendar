import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Puts the HTML of a user in elements the parser of a page treats each in its way.
 */
@WebComponent({
  selector: 'hosts-page',
  templateUrl: './hosts-page.xd.component.html'
})
export class HostsPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The HTML of a user.
   */
  public readonly html = computed(() => this.router.query()['h'] ?? '');
}
