import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed, signal } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Shows a list whose keys come from the URL, then the same one reversed.
 */
@WebComponent({
  selector: 'rows-page',
  templateUrl: './rows-page.xd.component.html'
})
export class RowsPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The rows.
   */
  public readonly rows = computed(() => (JSON.parse(this.router.query()['keys'] ?? '[]') as readonly unknown[]).map((key, index) => ({ key: key as string, text: `row ${index}` })));

  /**
   * The rows reversed, empty until the button is clicked.
   */
  public readonly reversed = signal<readonly { readonly key: string, readonly text: string }[]>([]);
}
