import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Writes a text of the URL everywhere a template takes one.
 */
@WebComponent({
  selector: 'echo-page',
  templateUrl: './echo-page.xd.component.html'
})
export class EchoPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The hostile text.
   */
  public readonly text = computed(() => this.router.query()['q'] ?? '');
}
