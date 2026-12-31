import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { Router } from '@xaendar/router';

/**
 * A choice in a shadow root of its own, counting its changes in `window.changes`, and the path it reads from the router,
 * looked up through the forms around it.
 */
@WebComponent({
  selector: 'select-box',
  templateUrl: './select-box.xd.component.html'
})
export class SelectBox extends CustomElement {
  /**
   * The router.
   */
  @Inject(Router)
  public accessor router!: Router;

  /**
   * Counts a change.
   */
  public change(): void {
    const page = window as { changes?: number };
    page.changes = (page.changes ?? 0) + 1;
  }
}
