import type { TriggerHandle } from '../../types/triggers/trigger-handle.type';
import type { TriggerList } from '../../types/triggers/trigger-list.type';

/**
 * The triggers armed for content waiting to be rendered or hydrated (see `armTriggers`): it fires once, when the first
 * of them fires, disarming the others, and nothing once it is disarmed. It is itself the listener of the triggers
 * listening to events (`interaction`, `hover`).
 *
 * N.B. Deliberate, to save memory: one object per list of triggers, holding the function of the module to run and its
 * argument, instead of the closures disarming the list, firing it once and calling the block, with their contexts and an
 * array of the functions disarming each trigger, which every block waiting paid. What disarms the triggers is kept as a
 * single handle, an array only from the second. Do not go back to closures.
 *
 * @template Argument - What the function run when a trigger fires receives.
 */
export class ArmedTriggers<Argument = unknown> implements TriggerList {
  /**
   * What disarms the triggers: a single handle, an array from the second, `null` with none and once disarmed.
   */
  private _handles: TriggerHandle | TriggerHandle[] | null = null;

  /**
   * Creates the list, without any trigger.
   *
   * @param _fire - Runs when the first trigger fires, with the argument: a function of a module. `null` once the list
   *   has fired or is disarmed.
   * @param _argument - What the function receives: the block waiting.
   */
  constructor(
    private _fire: ((argument: Argument) => void) | null,
    private readonly _argument: Argument
  ) { }

  /**
   * Fires the list at an event of a trigger listening to events.
   */
  public handleEvent(): void {
    this.fire();
  }

  /**
   * Fires the list: disarms its triggers, then runs its function. Does nothing once it has fired or is disarmed.
   */
  public fire(): void {
    const fire = this._fire;
    if (fire) {
      this.disarm();
      fire(this._argument);
    }
  }

  /**
   * Adds what disarms a trigger armed for the list.
   *
   * @param handle - What disarms the trigger.
   */
  public add(handle: TriggerHandle): void {
    const handles = this._handles;
    if (handles === null) {
      this._handles = handle;
    } else if (Array.isArray(handles)) {
      handles.push(handle);
    } else {
      this._handles = [handles, handle];
    }
  }

  /**
   * Disarms the triggers, in the order they were armed: the list fires no more.
   */
  public disarm(): void {
    this._fire = null;
    const handles = this._handles;
    this._handles = null;
    if (Array.isArray(handles)) {
      for (let i = 0; i < handles.length; i++) {
        handles[i].disarm(this);
      }
    } else if (handles) {
      handles.disarm(this);
    }
  }
}
