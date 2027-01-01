import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

/**
 * A menu crossed by typing: `@@typeahead` moves the focus to the command whose name starts with the characters typed.
 */
@WebComponent({
  selector: 'ex-edit-menu',
  styleUrl: './edit-menu.css',
  templateUrl: './edit-menu.xd.component.html'
})
export class EditMenuComponent extends CustomElement {
  /**
   * The commands.
   */
  public readonly commands = ['Undo', 'Redo', 'Cut', 'Copy', 'Paste', 'Paste as text', 'Select all'];
  /**
   * The command chosen.
   */
  public readonly chosen = signal('none');
}
