import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed, signal } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Forms whose fields have the names the URL gives, separated by commas: a form gives a field in place of its own member
 * of that name.
 */
@WebComponent({
  selector: 'fields-page',
  templateUrl: './fields-page.xd.component.html'
})
export class FieldsPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The names of the fields.
   */
  public readonly names = computed(() => (this.router.query()['n'] ?? '').split(','));

  /**
   * Changed by a button, read by the bindings of the form.
   */
  public readonly count = signal(0);

  /**
   * How many times the form was sent.
   */
  public readonly sent = signal(0);

  /**
   * The forms of a list.
   */
  public readonly rows = signal<readonly string[]>(['a', 'b', 'c']);

  /**
   * Whether the list is shown.
   */
  public readonly shown = signal(true);

  /**
   * Handles the submission.
   *
   * @param event - The submission.
   */
  public send(event: Event): void {
    event.preventDefault();
    this.sent.set(this.sent() + 1);
  }
}
