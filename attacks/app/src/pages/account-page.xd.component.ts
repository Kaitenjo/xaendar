import { CustomElement, WebComponent } from '@xaendar/core';
import { openDialog } from '@xaendar/directives';
import { ChildBox } from './child-box.xd.component';

/**
 * A page only the visitors with a `user` cookie may see, showing what it knows of them in a modal dialog.
 */
@WebComponent({
  selector: 'account-page',
  templateUrl: './account-page.xd.component.html'
})
export class AccountPage extends CustomElement {
  /**
   * Opens the dialog.
   */
  public show(): void {
    openDialog(ChildBox, { owner: this, label: 'Account', properties: [{ text: () => 'the balance of the visitor' }] });
  }
}
