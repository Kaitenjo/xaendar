import { CustomElement, Query, WebComponent, type QuerySignal } from '@xaendar/core';
import { email, FormFieldDirective, required } from '@xaendar/forms';
import { computed, signal } from '@xaendar/reactivity';

/**
 * An invitation, whose text fields are components: one named by its `<label>`, the other by its `aria-label`.
 */
@WebComponent({
  selector: 'ex-text-form',
  styleUrl: './text-form.css',
  templateUrl: './text-form.xd.component.html'
})
export class TextFormComponent extends CustomElement {
  /**
   * The form control of the email.
   */
  @Query.ref('email', { read: FormFieldDirective })
  public accessor emailField!: QuerySignal<FormFieldDirective | null>;
  /**
   * What the email must be.
   */
  public readonly checks = [required('Type an email.'), email('Type an email as name@example.com.')];
  /**
   * The error of the email to show: the first one, once the user has left the field.
   */
  public readonly emailError = computed(() => {
    const field = this.emailField();
    return field && !field.untouched() ? field.errors()[0]?.message ?? '' : '';
  });
  /**
   * The entries of the last submission, as `FormData` reads them.
   */
  public readonly sent = signal('');

  /**
   * Shows what the form sends, instead of sending it.
   *
   * @param event - The submit event.
   */
  public submit(event: SubmitEvent): void {
    event.preventDefault();
    this.sent.set(JSON.stringify(Object.fromEntries(new FormData(event.target as HTMLFormElement))));
  }
}
