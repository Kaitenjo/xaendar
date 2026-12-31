import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Nests components that each wait for data of their own, as many as the URL says.
 */
@WebComponent({
  selector: 'chain-page',
  templateUrl: './chain-page.xd.component.html'
})
export class ChainPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * How many components to nest.
   */
  public readonly depth = computed(() => Number(this.router.query()['depth'] ?? 1));
}
