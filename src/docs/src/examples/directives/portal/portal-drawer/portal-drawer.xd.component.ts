import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/core/signals';

/**
 * A drawer rendered at the end of the body of the document by `@@portal`, still part of the template of the component:
 * styled by its stylesheet, bound to its signals, removed with the `@if` holding it.
 */
@WebComponent({
  selector: 'ex-portal-drawer',
  styleUrl: './portal-drawer.css',
  templateUrl: './portal-drawer.xd.component.html'
})
export class PortalDrawerComponent extends CustomElement {
  /**
   * Whether the drawer is open.
   */
  public readonly open = signal(false);

  /**
   * How many times the button of the drawer was pressed.
   */
  public readonly count = signal(0);
}
