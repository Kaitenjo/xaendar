import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Writes a value of the URL in each kind of style and class.
 */
@WebComponent({
  selector: 'style-page',
  templateUrl: './style-page.xd.component.html'
})
export class StylePage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The value.
   */
  public readonly value = computed(() => this.router.query()['v'] ?? '');

  /**
   * The value, under a key of the URL.
   */
  public readonly values = computed(() => ({ [this.router.query()['k'] || 'color']: this.value() }));
}
