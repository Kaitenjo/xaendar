import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

/**
 * A panel shown after an asynchronous permission check. The browser alone renders the checks (@client): a server keeps
 * the signals of a module from a page to the next, and would list the checks of them all.
 */
@WebComponent({
  selector: 'ex-admin-panel',
  styleUrl: './admin-panel.css',
  templateUrl: './admin-panel.xd.component.html'
})
export class AdminPanelComponent extends CustomElement {
  /**
   * The current user.
   */
  public readonly user = signal('admin');

  /**
   * Switches user.
   *
   * @param user - The new user.
   */
  public login(user: string): void {
    this.user.set(user);
  }

  /**
   * Switches to the guest and back to the admin at once, as a fast typist would.
   */
  public race(): void {
    this.user.set('guest');
    setTimeout(() => this.user.set('admin'), 300);
  }
}
