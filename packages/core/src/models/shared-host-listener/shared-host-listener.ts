import type { HostListenerBinding } from '../../types/host/host-listener-binding.type';
import type { StoppableEvent } from '../../types/host/stoppable-event.type';
import { reportError } from '../../utils/report-error/report-error.util';
import { callHostListener, handlesHostEvent } from '../host-listener-run/host-listener-run';
import type { SharedHostListenerRun } from '../shared-host-listener-run/shared-host-listener-run';

/**
 * The key under which an event tells that a listener sharing a native one stopped its immediate propagation (see
 * {@link stopImmediately}).
 */
export const STOPPED = Symbol('stopped');

/**
 * The most holes the entries of a shared listener keep before they are closed up (see `SharedHostListener.add`).
 */
const SPARE_ENTRIES = 32;

/**
 * Stops the immediate propagation of an event handled by listeners sharing a native one, telling them so: the
 * `stopImmediatePropagation` an event is given while they handle it. The browser stops the listeners following the
 * native one, and the shared listener the entries following the one calling it, which the browser cannot tell apart.
 *
 * N.B. Deliberate: a function of the module, called with the event as `this`, given to every event instead of a closure
 * created for each. An event tells no other way that its immediate propagation was stopped.
 *
 * @param this - The event.
 */
function stopImmediately(this: StoppableEvent): void {
  this[STOPPED] = true;
  Event.prototype.stopImmediatePropagation.call(this);
}

/**
 * The listener every `@HostListener` of the window, or of the document, with the same event and the same options
 * shares: the only one registered with the browser, calling the methods of the owners in the order they started
 * listening.
 *
 * It behaves as the listeners it stands for would: an owner starting to listen while an event is handled is not called
 * for it, one that stops listening meanwhile is no longer called, a listener declaring `once` leaves before its call,
 * an error thrown by a method is reported and the others are called anyway, and `stopImmediatePropagation` stops the
 * owners not called yet. The native listener is registered while at least one owner listens.
 *
 * N.B. Deliberate, to save time and memory: the browser searches the listeners of a target at each one added or
 * removed, so a listener per instance on the window made connecting, and disconnecting, thousands of instances take a
 * time growing with their square, and cost each one a registration in the browser. The entries are an array an entry
 * leaves by its index, leaving a hole closed up later, so that neither joining nor leaving searches them. One thing
 * differs from a listener per instance: a listener another code registers on the same target between two owners is
 * called after both, not between them. Do not go back to a listener per instance.
 */
export class SharedHostListener {
  /**
   * The shared listeners, by their target, their event and their options.
   */
  private static readonly _byKey = new Map<string, SharedHostListener>();

  /**
   * The shared listener of each `@HostListener`, so that an owner finds it without composing its key.
   */
  private static readonly _byBinding = new WeakMap<HostListenerBinding, SharedHostListener>();

  /**
   * The entries, in the order they joined: `null` where one left.
   */
  private readonly _runs = new Array<SharedHostListenerRun | null>();

  /**
   * How many entries are listening.
   */
  private _count = 0;

  /**
   * How many events are being handled: more than one when a method dispatches the event again.
   */
  private _handling = 0;

  /**
   * The target the native listener is registered on, `null` while no entry listens.
   */
  private _listening: EventTarget | null = null;

  /**
   * Creates the shared listener of an event of a target.
   *
   * @param _target - The name of the target among the globals: `window` or `document`.
   * @param _name - The name of the event.
   * @param _options - The options the native listener is registered with.
   */
  private constructor(
    private readonly _target: NonNullable<HostListenerBinding['target']>,
    private readonly _name: string,
    private readonly _options: AddEventListenerOptions
  ) { }

  /**
   * Returns the listener shared by the owners of a `@HostListener` of the window or of the document, creating it for
   * the first one: one for each target, event, phase and `passive`, whatever class declares them.
   *
   * @param binding - The listener, an entry of the metadata of a class, naming its target.
   * @returns The shared listener.
   */
  public static of(binding: HostListenerBinding): SharedHostListener {
    let shared = SharedHostListener._byBinding.get(binding);
    if (!shared) {
      const capture = !!binding.options?.capture;
      const passive = binding.options?.passive;
      const key = `${binding.target}:${binding.name}:${capture}:${passive}`;
      shared = SharedHostListener._byKey.get(key);
      if (!shared) {
        shared = new SharedHostListener(binding.target!, binding.name, { capture, passive });
        SharedHostListener._byKey.set(key, shared);
      }

      SharedHostListener._byBinding.set(binding, shared);
    }

    return shared;
  }

  /**
   * Adds an entry, called from the next event on: the first one registers the native listener, or the next one once
   * the target exists (`visualViewport` is `null` in a document not fully active, missing in some environments).
   *
   * @param run - The entry.
   */
  public add(run: SharedHostListenerRun): void {
    this._count++;
    if (!this._listening) {
      const target = globalThis[this._target] as EventTarget | null | undefined;
      if (target) {
        target.addEventListener(this._name, this, this._options);
        this._listening = target;
      }
    }

    const runs = this._runs;
    // The holes are closed up once they are most of the entries, never while an event is handled, which reads them by index
    if (!this._handling && runs.length > SPARE_ENTRIES && runs.length > 2 * this._count) {
      this._closeUp();
    }

    run.index = runs.length;
    runs.push(run);
  }

  /**
   * Removes an entry, no longer called from now on, the event being handled included: the last one removes the native
   * listener. An entry that already left, as one declaring `once` does when it is called, is left alone.
   *
   * @param run - The entry.
   */
  public remove(run: SharedHostListenerRun): void {
    const { index } = run;
    if (index === -1) {
      return;
    }

    run.index = -1;
    this._runs[index] = null;
    if (--this._count === 0) {
      this._listening?.removeEventListener(this._name, this, this._options);
      this._listening = null;
      this._empty();
    }
  }

  /**
   * Handles an event, calling the method of each entry listening when it started, in the order they joined, until one
   * stops its immediate propagation.
   *
   * @param event - The event.
   */
  public handleEvent(event: StoppableEvent): void {
    const runs = this._runs;
    // The entries joining from now on are not called for this event, as a listener added while one is handled
    const { length } = runs;
    event.stopImmediatePropagation = stopImmediately;
    /*
      Left by a previous dispatch of the same event, which the browser ends clearing its own flag: one stopped during
      this dispatch, by another listener, would not reach this one
    */
    event[STOPPED] = false;
    this._handling++;
    try {
      for (let i = 0; i < length && !event[STOPPED]; i++) {
        const run = runs[i];
        if (run) {
          this._call(run, event);
        }
      }
    } finally {
      this._handling--;
      this._empty();
    }
  }

  /**
   * Calls the method of an entry with an event: an entry declaring `once` leaves first, and an error the method throws
   * is reported, the entries after it being called anyway.
   *
   * @param run - The entry.
   * @param event - The event.
   */
  private _call(run: SharedHostListenerRun, event: Event): void {
    const { binding } = run;
    // A key event calls only for its key, and leaves only then when it declares `once`
    if (!handlesHostEvent(binding, event)) {
      return;
    }

    if (binding.options?.once || binding.keyOnce) {
      this.remove(run);
    }

    try {
      callHostListener(run.owner, run.binding, event);
    } catch (error) {
      reportError(error);
    }
  }

  /**
   * Drops the holes once no entry listens and no event is handled: the entries of the next owners start from the first.
   */
  private _empty(): void {
    if (!this._count && !this._handling) {
      this._runs.length = 0;
    }
  }

  /**
   * Closes up the holes the entries that left have left, telling the ones listening their new index.
   */
  private _closeUp(): void {
    const runs = this._runs;
    let next = 0;
    for (let i = 0; i < runs.length; i++) {
      const run = runs[i];
      if (run) {
        run.index = next;
        runs[next++] = run;
      }
    }

    runs.length = next;
  }
}
