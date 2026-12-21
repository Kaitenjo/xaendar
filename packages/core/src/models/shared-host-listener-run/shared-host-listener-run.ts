import type { EventHost } from '../../types/event/event-host.type';
import type { HostListenerBinding } from '../../types/host/host-listener-binding.type';
import type { SharedHostListener } from '../shared-host-listener/shared-host-listener';

/**
 * The index of an entry its owner, suspended, took out of the shared listener (see `SharedHostListenerRun.suspend`).
 */
const SUSPENDED = -2;

/**
 * A `@HostListener` of a web component or of a custom directive listening to the window or to the document: an entry of
 * the listener every owner listening to the same event shares (see `SharedHostListener`), leaving it when the context
 * of the owner is cleared.
 *
 * N.B. Deliberate, to save memory and time: the owner registers no listener of its own with the browser, so the object
 * holds what the shared listener calls and where it stands among its entries, to leave them without searching them. Do
 * not register a listener per owner with `addEventListener`: the browser searches the listeners of a target at each
 * one added, and thousands of instances took seconds to connect.
 */
export class SharedHostListenerRun {
  /**
   * The index of the entry among the ones of the shared listener, `-1` while it is not one of them: before it joins
   * them, and once it has left them; `-2` while its owner is suspended, which takes it back when it resumes.
   */
  public index = -1;

  /**
   * Creates the entry, which the shared listener is then given (`shared.add(run)`).
   *
   * @param owner - The web component or the custom directive declaring the listener.
   * @param binding - The listener, an entry of the metadata of the class of the owner.
   * @param _shared - The listener shared by every owner listening to the same event.
   */
  constructor(
    public readonly owner: EventHost,
    public readonly binding: HostListenerBinding,
    private readonly _shared: SharedHostListener
  ) { }

  /**
   * Leaves the shared listener, when the context of its owner is cleared.
   */
  public dispose(): void {
    if (this.index === SUSPENDED) {
      this.index = -1;
      return;
    }

    this._shared.remove(this);
  }

  /**
   * Leaves the shared listener while its owner is suspended, removed from the document with the DOM APIs: the window
   * would hold it, and call it, for good. An entry that left already (`once`) stays out.
   */
  public suspend(): void {
    if (this.index >= 0) {
      this._shared.remove(this);
      this.index = SUSPENDED;
    }
  }

  /**
   * Joins the shared listener again as its owner resumes, when it left it suspending (see {@link suspend}).
   */
  public resume(): void {
    if (this.index === SUSPENDED) {
      this.index = -1;
      this._shared.add(this);
    }
  }
}
