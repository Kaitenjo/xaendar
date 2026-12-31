import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * A page the server sends in as many parts as the URL says.
 */
@WebComponent({
  selector: 'parts-page',
  templateUrl: './parts-page.xd.component.html'
})
export class PartsPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The parts.
   */
  public readonly parts = computed(() => Array.from({ length: Number(this.router.query()['n'] ?? 0) }, (_, index) => index));
}
