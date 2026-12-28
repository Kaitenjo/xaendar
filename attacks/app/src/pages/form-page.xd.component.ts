import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * A form with a field whose name comes from the URL.
 */
@WebComponent({
  selector: 'form-page',
  templateUrl: './form-page.xd.component.html'
})
export class FormPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The name of the field.
   */
  public readonly name = computed(() => this.router.query()['n'] ?? '');

  /**
   * Handles the submission, counting them in `window.payments`.
   *
   * @param event - The submission.
   */
  public send(event: Event): void {
    event.preventDefault();
    const page = window as { payments?: number };
    page.payments = (page.payments ?? 0) + 1;
  }
}
