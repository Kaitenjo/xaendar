import { CustomElement, WebComponent } from '@xaendar/core';

/**
 * Links that keep the query of the page and tell which one is active by it.
 */
@WebComponent({
  selector: 'tabs-page',
  templateUrl: './tabs-page.xd.component.html'
})
export class TabsPage extends CustomElement {
  /**
   * The tabs.
   */
  public readonly tabs = [1, 2, 3, 4, 5, 6, 7, 8];
}
