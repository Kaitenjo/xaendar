import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/core/signals';

/**
 * A panel keeping the focus while it is open: `@@focusTrap` sends the Tab key round its fields and buttons, the field a
 * component renders in its shadow root included, and gives the focus back to the button opening it once closed.
 */
@WebComponent({
  selector: 'ex-focus-trap-panel',
  styleUrl: './focus-trap-panel.css',
  templateUrl: './focus-trap-panel.xd.component.html'
})
export class FocusTrapPanelComponent extends CustomElement {
  /**
   * Whether the panel is open.
   */
  public readonly open = signal(false);
  /**
   * The name saved.
   */
  public readonly name = signal('Ada');
  /**
   * The name being written in the panel.
   */
  public readonly draft = signal('');

  /**
   * Opens the panel on the name saved.
   */
  public edit(): void {
    this.draft.set(this.name());
    this.open.set(true);
  }

  /**
   * Saves the name and closes the panel, which gives the focus back to the button opening it.
   */
  public save(): void {
    this.name.set(this.draft());
    this.open.set(false);
  }
}
