import type { NoArgsFunction, NoArgsVoidFunction } from '@xaendar/types';
import { _runBinding, createEffect } from '../../models/effect/effect';
import { COMPUTED_PROTOTYPE } from '../../signals/computed/computed';
import { NODE } from '../../signals/node/node.symbol';
import type { Computed } from '../../signals/types/computed.type';
import { untracked } from '../../signals/untracked';
import type { Effect } from '../../types/effect.type';
import type { LiveNode } from '../../types/live-node.type';
import { stateOptions } from '../state-options/state-options.util';

/**
 * The class of the nodes, defined by the first signal created (see {@link defineLiveClass}).
 */
let LiveClass: ReturnType<typeof defineLiveClass> | undefined;

/**
 * The options every node shares: never equal, since a node is told of a change only once its value changed (see
 * {@link deliver}), and the hooks the signals call, with the node as `this`, when something live starts or stops reading
 * it, which can read nor write no signal.
 *
 * N.B. Deliberate, to save memory: one object for every signal, the node being the `this` of its hooks. Do not give a
 * node hooks of its own.
 */
const LIVE_OPTIONS = {
  equals: (): boolean => false,
  watched(this: unknown): void {
    want(this as LiveNode, true);
  },
  unwatched(this: unknown): void {
    want(this as LiveNode, false);
  }
};

/**
 * Defines the class of the nodes, a subclass of `Signal.State`, once: by the first signal created instead of at module
 * level, since `Signal` is installed by `loadSignals()`, as the class of the effects is.
 *
 * @returns The class.
 */
function defineLiveClass(): new (start: LiveNode['start'], idle: LiveNode['idle'], initial: unknown) => LiveNode {
  const options = stateOptions<undefined>(LIVE_OPTIONS);
  return class extends Signal.State<undefined> implements LiveNode {
    /**
     * Starts following what gives the values, telling them with {@link deliver}, and returns what stops it.
     */
    public readonly start: (node: LiveNode) => NoArgsVoidFunction | void;
    /**
     * Gives the value while nothing is followed, `undefined` when the last one received is kept.
     */
    public readonly idle: NoArgsFunction<unknown> | undefined;
    /**
     * The last value.
     */
    public value: unknown;
    /**
     * Whether something read another value than {@link value}, or the error of `idle`: the next one is then told, whatever it
     * is.
     */
    public diverged = false;
    /**
     * The error reading the signal throws while {@link failed}.
     */
    public error: unknown;
    /**
     * Whether what the signal follows failed after the last value: forgotten once it stops, so that reading it again
     * follows it again.
     */
    public failed = false;
    /**
     * Whether something live reads the signal.
     */
    public wanted = false;
    /**
     * Whether the values are followed: what {@link wanted} becomes in a microtask.
     */
    public started = false;
    /**
     * Whether the microtask giving {@link started} the value of {@link wanted} is queued.
     */
    public scheduled = false;
    /**
     * What stops following the values, while they are followed.
     */
    public stop: NoArgsVoidFunction | void = undefined;

    /**
     * Creates the node, following nothing.
     *
     * @param start - Starts following what gives the values.
     * @param idle - Gives the value while nothing is followed.
     * @param initial - The value until the first one, without `idle`.
     */
    constructor(start: (node: LiveNode) => NoArgsVoidFunction | void, idle: NoArgsFunction<unknown> | undefined, initial: unknown) {
      super(undefined, options);
      this.start = start;
      this.idle = idle;
      this.value = initial;
    }
  };
}

/**
 * Creates a read-only signal following what gives its values only while something live reads it: a binding of a
 * component in the page, an effect. It needs no owner: a component leaving the page stops reading it, removed with the
 * DOM APIs included, and what it follows is let go. On the server, where nothing is watched, it follows nothing.
 *
 * It starts and stops in a microtask, not in the hooks of the signals, which can read nor write no signal, as what is
 * followed may (an observable giving its value at once); and one read again meanwhile, by the component taking the place
 * of another, never stops.
 *
 * @template Value - The type of the value.
 * @param start - Starts following what gives the values, given to {@link deliver}, and returns what stops it.
 * @param idle - Gives the value while nothing is followed, untracked; without it the last value received is kept.
 * @param initial - The value until the first one, without `idle`.
 * @returns The signal.
 */
export function liveSignal<Value>(start: (node: LiveNode) => NoArgsVoidFunction | void, idle?: NoArgsFunction<Value>, initial?: Value): Computed<Value> {
  LiveClass ??= defineLiveClass();
  const node = new LiveClass(start, idle, initial);
  // The getter keeps its node in its closure, and gives it when called with its key (see `signal`)
  return Object.setPrototypeOf((key?: unknown) => key === undefined || key !== NODE ? read(node) : node, COMPUTED_PROTOTYPE);
}

/**
 * Gives a signal its next value, dropped when it is the one it holds and all its readers have, or once the signal follows
 * nothing.
 *
 * @param node - The node of the signal.
 * @param value - The value, or the error reading the signal throws from now on.
 * @param failed - Whether it is an error.
 * @returns `true` when the signal changed.
 */
export function deliver(node: LiveNode, value: unknown, failed = false): boolean {
  if (!node.started || !node.diverged && failed === node.failed && Object.is(value, failed ? node.error : node.value)) {
    return false;
  }

  node.diverged = false;
  node.failed = failed;
  if (failed) {
    node.error = value;
  } else {
    node.value = value;
    node.error = undefined;
  }

  node.set(undefined);
  return true;
}

/**
 * Gives a signal the value a function returns, untracked, or the error it throws.
 *
 * @param node - The node of the signal.
 * @param read - Gives the value.
 */
export function deliverFrom(node: LiveNode, read: NoArgsFunction<unknown>): void {
  let value: unknown;
  let failed = false;
  try {
    value = untracked(read);
  } catch (error) {
    value = error;
    failed = true;
  }

  deliver(node, value, failed);
}

/**
 * Follows the values of a function reading signals: called with the current one, then with each other one, a change of
 * what the function reads giving the same value being none.
 *
 * N.B. Deliberate, to save memory: the effect compares the values itself. Do not read the function through a computed
 * signal, which every signal followed would keep.
 *
 * @param source - Reads the signals.
 * @param next - Receives the value, or the error `source` threw, untracked.
 * @returns What stops following them.
 */
export function follow(source: NoArgsFunction<unknown>, next: (value: unknown, failed: boolean) => void): NoArgsVoidFunction {
  let last: unknown;
  // `undefined` until the first value, which is told whatever it is
  let lastFailed: boolean | undefined;
  const effect = createEffect(() => {
    let value: unknown;
    let failed = false;
    try {
      value = source();
    } catch (error) {
      value = error;
      failed = true;
    }

    if (failed !== lastFailed || !Object.is(value, last)) {
      last = value;
      lastFailed = failed;
      untracked(() => next(value, failed));
    }
  });
  return () => effect.dispose();
}

/**
 * Follows what a function reading signals opens (a subscription, an iteration), closing it and opening the next one
 * whenever a signal it read changes. What it opens stops by its `AbortSignal`.
 *
 * The signal goes back to its initial value before another one is opened, the signals changed while nothing read it
 * included: neither the value nor the error of the one closed is of the next, which may give nothing. Opened again with
 * the same signals, it keeps its last value.
 *
 * N.B. Deliberate, to save memory: run as the bindings of the templates are, so that nothing is kept of an `open` reading
 * no signal, as the one of an observable given directly, which nothing can run again.
 *
 * @param initial - The value of the signal until the next one gives its first.
 * @param open - Opens it, tracked, for the node given.
 * @returns The `start` of the node: it gives the error opening one throws, and returns what closes the last one, and opens
 *   no other.
 */
export function connect(initial: unknown, open: (node: LiveNode, abortSignal: AbortSignal) => void): (node: LiveNode) => NoArgsVoidFunction {
  let controller: AbortController | undefined;
  let effect: Effect | null = null;
  let changed = false;
  return node => {
    if (effect) {
      refreshIdleSources(effect);
      // Disposed, the last effect runs only when a signal it read changed since, and only tells it
      effect.get();
    }

    controller = undefined;
    const run = _runBinding(() => {
      if (controller?.signal.aborted) {
        changed = true;
        return;
      }

      if (controller || changed) {
        untracked(() => controller?.abort());
        deliver(node, initial);
        changed = false;
      }

      controller = new AbortController();
      try {
        open(node, controller.signal);
      } catch (error) {
        deliver(node, error, true);
      }
    }, undefined);
    const current = effect = typeof run === 'object' ? run : null;
    return () => {
      try {
        current?.dispose();
      } finally {
        // Closed all the same when the `unwatched` callback of a signal `open` read throws
        controller?.abort();
      }
    };
  };
}

/**
 * Reads a signal, tracked.
 *
 * @param node - The node of the signal.
 * @returns The value.
 * @throws The error it holds, or the one of its `idle`.
 */
function read(node: LiveNode): unknown {
  if (!node.started && node.idle) {
    if (node.wanted) {
      node.get();
      // Not kept, nor told to the readers there are, which have the one kept: the first value followed is told to them all
      const value = readIdle(node, node.idle);
      node.diverged ||= !Object.is(value, node.value);
      return value;
    }

    try {
      refreshIdle(node, node.idle);
    } finally {
      // Tracked when it throws too: what caught the error is told of the next value
      node.get();
    }

    return node.value;
  }

  node.get();

  if (node.failed) {
    throw node.error;
  }

  return node.value;
}

/**
 * Calls the `idle` of a signal, remembering that a reader got its error when it throws.
 *
 * @param node - The node of the signal.
 * @param idle - Its `idle`.
 * @returns The value.
 * @throws The error of `idle`.
 */
function readIdle(node: LiveNode, idle: NoArgsFunction<unknown>): unknown {
  try {
    return untracked(idle);
  } catch (error) {
    node.diverged = true;
    throw error;
  }
}

/**
 * Gives a signal nothing reads the value of its `idle`, told as any change to what read the last one and is no longer
 * live (a computed signal, the effect of a component out of the page), which would keep it otherwise: the first value
 * followed, being the one kept here, would be no change.
 *
 * @param node - The node.
 * @param idle - Its `idle`.
 * @throws The error of `idle`.
 */
function refreshIdle(node: LiveNode, idle: NoArgsFunction<unknown>): void {
  const value = readIdle(node, idle);
  if (node.diverged || !Object.is(value, node.value)) {
    node.diverged = false;
    node.value = value;
    node.set(undefined);
  }
}

/**
 * Brings up to date the signals a disposed effect read, directly or through computed ones, that nothing follows: no
 * change of what they follow has told them.
 *
 * @param effect - The effect.
 */
function refreshIdleSources(effect: Effect): void {
  const sources = new Set(Signal.subtle.introspectSources(effect));
  // The ones added meanwhile are visited too
  for (const source of sources) {
    if (source instanceof LiveClass!) {
      if (!source.started && !source.wanted && source.idle) {
        try {
          refreshIdle(source, source.idle);
        } catch {
          // Thrown to what reads it next
          source.set(undefined);
        }
      }
    } else if (source instanceof Signal.Computed) {
      for (const inner of Signal.subtle.introspectSources(source)) {
        sources.add(inner);
      }
    }
  }
}

/**
 * Tells a node whether something live reads it, which it follows in a microtask.
 *
 * @param node - The node.
 * @param wanted - Whether something does.
 */
function want(node: LiveNode, wanted: boolean): void {
  node.wanted = wanted;
  if (!node.scheduled) {
    node.scheduled = true;
    queueMicrotask(() => settle(node));
  }
}

/**
 * Starts or stops following the values, as {@link LiveNode.wanted} tells by now.
 *
 * @param node - The node.
 */
function settle(node: LiveNode): void {
  node.scheduled = false;
  if (node.wanted === node.started) {
    return;
  }

  node.started = node.wanted;
  if (node.wanted) {
    try {
      node.stop = node.start(node);
    } catch (error) {
      deliver(node, error, true);
    }
  } else {
    const { stop } = node;
    node.stop = undefined;
    if (node.failed) {
      node.failed = false;
      node.error = undefined;
      // Reading it gives the value again: what caught the error and is no longer live would keep it otherwise
      node.set(undefined);
    }

    stop?.();
  }
}
