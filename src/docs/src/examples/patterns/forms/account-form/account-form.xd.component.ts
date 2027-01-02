import { CustomElement, Query, WebComponent, type QuerySignal } from '@xaendar/core';
import { FormFieldDirective, FormStateDirective, type FormError, type FormSendErrors } from '@xaendar/forms';
import { createAccount } from './account.service';

/**
 * A form sent to a server, which may refuse an email already registered, or not answer at all.
 */
@WebComponent({
  selector: 'ex-account-form',
  styleUrl: './account-form.css',
  templateUrl: './account-form.xd.component.html'
})
export class AccountFormComponent extends CustomElement {
  /**
   * The state of the form.
   */
  @Query.ref('account', { read: FormStateDirective })
  public accessor state!: QuerySignal<FormStateDirective | null>;
  /**
   * The form control of the email.
   */
  @Query.ref('email', { read: FormFieldDirective })
  public accessor emailField!: QuerySignal<FormFieldDirective | null>;
  /**
   * The form control of the name.
   */
  @Query.ref('name', { read: FormFieldDirective })
  public accessor nameField!: QuerySignal<FormFieldDirective | null>;

  /**
   * Sends the form, called once its fields are valid: an arrow function, which keeps its `this` when the directive calls
   * it.
   *
   * @param data - The values of the fields.
   * @returns The errors of the server, nothing once the account is saved.
   */
  public readonly save = async (data: FormData): Promise<FormSendErrors | undefined> => {
    try {
      const { taken } = await createAccount(data);
      return taken ? { email: 'This email is already registered.' } : undefined;
    } catch {
      return { account: 'The server does not answer: nothing was saved.' };
    }
  };

  /**
   * Gives the errors of a field to show: once the user has left it, or tried to submit the form.
   *
   * @param control - The form control of the field, `null` before the render.
   * @returns Its errors, none while it is untouched.
   */
  public shownErrors(control: FormFieldDirective | null): readonly FormError[] {
    return control && !control.untouched() ? control.errors() : [];
  }
}
