import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Writes a text of the URL in classes, parts and the attributes that load or follow a URL.
 */
@WebComponent({
  selector: 'values-page',
  templateUrl: './values-page.xd.component.html'
})
export class ValuesPage extends CustomElement {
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
