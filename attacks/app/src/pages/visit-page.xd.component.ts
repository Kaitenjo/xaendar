import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';
import { Visit } from '../server.services';

/**
 * Shows what the guard of its route left in a service, and what its route preloaded.
 */
@WebComponent({
  selector: 'visit-page',
  templateUrl: './visit-page.xd.component.html'
})
export class VisitPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * What the guard learnt of the visitor.
   */
  @Inject(Visit)
  private accessor visit!: Visit;

  /**
   * All of it.
   */
  public readonly text = computed(() => JSON.stringify([this.visit.answer, this.router.preloaded()]));
}
