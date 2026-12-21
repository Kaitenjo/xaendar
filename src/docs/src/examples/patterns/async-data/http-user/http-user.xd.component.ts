import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/core/signals';
import { HttpError, httpResource } from '@xaendar/http';

/**
 * A user, as the JSON files of the site give it.
 */
type User = {
  /**
   * The identifier of the user.
   */
  readonly id: number;
  /**
   * The full name.
   */
  readonly name: string;
  /**
   * The e-mail address.
   */
  readonly email: string;
};

/**
 * Fetches a user with httpResource, rendering it with @await.
 */
@WebComponent({
  selector: 'ex-http-user',
  styleUrl: './http-user.css',
  templateUrl: './http-user.xd.component.html'
})
export class HttpUserComponent extends CustomElement {
  /**
   * The ids offered, the last one without a file.
   */
  public readonly ids = [1, 2, 3, 4];
  /**
   * The id of the user to show, `undefined` until one is picked: nothing is fetched meanwhile.
   */
  public readonly selected = signal<number | undefined>(undefined);
  /**
   * The user picked, fetched again whenever `selected` changes.
   */
  public readonly user = httpResource<User>(() => {
    const id = this.selected();
    return id === undefined ? undefined : `/examples/users/${id}.json`;
  }, { owner: this });

  /**
   * Describes what the request failed with.
   *
   * @param error - The error of the resource.
   * @returns Its status for an `HttpError`, else its message.
   */
  public describe(error: unknown): string {
    return error instanceof HttpError ? `The server answered ${error.status}` : String(error);
  }
}
