import { CustomElement, Query, WebComponent, type QuerySignal } from '@xaendar/core';
import { asyncValidator, FormFieldDirective, minLength } from '@xaendar/forms';
import { signal } from '@xaendar/reactivity';
import { isNicknameTaken } from './nickname.service';

/**
 * A nickname the server checks while the user types it.
 */
@WebComponent({
  selector: 'ex-nickname-field',
  styleUrl: './nickname-field.css',
  templateUrl: './nickname-field.xd.component.html'
})
export class NicknameFieldComponent extends CustomElement {
  /**
   * The form control of the nickname.
   */
  @Query.ref('nickname', { read: FormFieldDirective })
  public accessor nicknameField!: QuerySignal<FormFieldDirective | null>;
  /**
   * The nickname sent.
   */
  public readonly chosen = signal('');
  /**
   * The validators of the nickname: the server is asked last, and only for one long enough.
   */
  public readonly checks = [
    minLength(3, 'At least 3 characters.'),
    asyncValidator(async (value, signal) => {
      const taken = await isNicknameTaken(String(value), signal);
      return taken ? { taken: 'This nickname is taken.' } : undefined;
    })
  ];

  /**
   * Takes the nickname: the browser submits the form only once the server has answered that it is free.
   *
   * @param event - The `submit`.
   */
  public submit(event: SubmitEvent): void {
    event.preventDefault();
    this.chosen.set(String(new FormData(event.target as HTMLFormElement).get('nickname')));
  }
}
