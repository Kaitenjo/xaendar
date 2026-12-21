import { CustomElement, WebComponent } from '@xaendar/core';
import { computed, resource, signal } from '@xaendar/core/signals';
import { fetchUser } from './api';

/**
 * Loads a user, showing the loading, error and data states.
 */
@WebComponent({
  selector: 'ex-user-loader',
  styleUrl: './user-loader.css',
  templateUrl: './user-loader.xd.component.html'
})
export class UserLoaderComponent extends CustomElement {
  /**
   * The ids offered, the last one unknown to the server.
   */
  public readonly ids = [1, 2, 3, 4];
  /**
   * The id of the user to show, `undefined` until one is picked.
   */
  public readonly selected = signal<number | undefined>(undefined);
  /**
   * The user picked, loaded again whenever `selected` changes, the request in progress aborted.
   */
  public readonly user = resource(
    () => this.selected(),
    ({ params, abortSignal }) => fetchUser(params, abortSignal),
    { owner: this }
  );
  /**
   * The message of what the loader rejected with, read while the user is in error.
   */
  public readonly failure = computed(() => (this.user.error() as Error | undefined)?.message);
}
