import { CustomElement, WebComponent } from '@xaendar/core';
import { resource, signal } from '@xaendar/core/signals';
import { fetchUser } from '../user-loader/api';

/**
 * Two loaders receiving the same requests: one keeps the last answer to arrive, the other, a resource, the last one
 * asked for.
 */
@WebComponent({
  selector: 'ex-race',
  styleUrl: './race.css',
  templateUrl: './race.xd.component.html'
})
export class RaceComponent extends CustomElement {
  /**
   * The user asked for last, 0 before the first request.
   */
  public readonly selected = signal(0);
  /**
   * The user shown by the naive loader.
   */
  public readonly naive = signal('—');
  /**
   * The user shown by the resource, which aborts the request a newer one replaces.
   */
  public readonly safe = resource(
    () => this.selected() || undefined,
    ({ params, abortSignal }) => fetchUser(params, abortSignal),
    { owner: this }
  );

  /**
   * Asks for the slow user 1, then for user 2 a moment later.
   */
  public async race(): Promise<void> {
    this._ask(1);
    await new Promise(resolve => setTimeout(resolve, 100));
    this._ask(2);
  }

  /**
   * Sends the same request to both loaders.
   *
   * @param id - The id of the user.
   */
  private _ask(id: number): void {
    this.selected.set(id);
    this.naive.set('loading…');
    this._loadNaive(id);
  }

  /**
   * Shows whatever answer arrives, in the order it arrives.
   *
   * @param id - The id of the user.
   */
  private async _loadNaive(id: number): Promise<void> {
    const user = await fetchUser(id);
    this.naive.set(user.name);
  }
}
