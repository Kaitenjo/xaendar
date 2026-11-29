import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/core/signals';

/**
 * A menu opened above the page by the platform, from inside a box that clips its content: the popover goes into the
 * top layer, its rules and bindings those of the component, and the anchor positions it below its button.
 */
@WebComponent({
  selector: 'ex-popover-menu',
  styleUrl: './popover-menu.css',
  templateUrl: './popover-menu.xd.component.html'
})
export class PopoverMenuComponent extends CustomElement {
  /**
   * The actions of the menu.
   */
  public readonly actions = ['Rename', 'Duplicate', 'Archive'];

  /**
   * The action chosen last.
   */
  public readonly chosen = signal('none');
}
