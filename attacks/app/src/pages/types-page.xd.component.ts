import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Gives what the visitor writes to the attributes a browser runs, or loads what it runs from, beside others whose value
 * the template writes: of an element, of a component and of an element with a directive.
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
   * The element given the value: each alone, as the browser refusing one stops the page there.
   */
  public readonly bound = computed(() => this.router.query()['on'] ?? '');

  /**
   * What the visitor writes.
   */
  public readonly value = computed(() => this.router.query()['u'] ?? '');
}
