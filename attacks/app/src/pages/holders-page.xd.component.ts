import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Shows the HTML of a user in the elements a parser closes early.
 */
@WebComponent({
  selector: 'holders-page',
  templateUrl: './holders-page.xd.component.html'
})
export class HoldersPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The HTML.
   */
  public readonly html = computed(() => this.router.query()['h'] ?? '');
}
