import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * A document only its owner may see: `/doc/mine` is theirs, any other is not.
 */
@WebComponent({
  selector: 'doc-page',
  templateUrl: './doc-page.xd.component.html'
})
export class DocPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The document, the parameter of the route.
   */
  public readonly documentId = computed(() => this.router.params()['id']);
}
