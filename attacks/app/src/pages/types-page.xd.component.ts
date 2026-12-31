import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Gives a URL to an element that runs what it loads, beside others whose URL the template writes.
 */
@WebComponent({
  selector: 'types-page',
  templateUrl: './types-page.xd.component.html'
})
export class TypesPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The URL.
   */
  public readonly url = computed(() => this.router.query()['u'] ?? '');
}
