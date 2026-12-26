import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

/**
 * Pays once: the button is disabled as soon as it is clicked.
 */
@WebComponent({
  selector: 'pay-page',
  templateUrl: './pay-page.xd.component.html'
})
export class PayPage extends CustomElement {
  /**
   * Whether the payment has started.
   */
  public readonly busy = signal(false);

  /**
   * Pays, counting the payments in `window.payments`.
   *
   * @param event - The submission, when it comes from the form.
   */
  public pay(event?: Event): void {
    event?.preventDefault();
    this.busy.set(true);
    const page = window as { payments?: number };
    page.payments = (page.payments ?? 0) + 1;
  }
}
