import { computed, _NODE as NODE, _RESOURCE_PROTOTYPE as RESOURCE_PROTOTYPE, signal, untracked, writableComputed } from '@xaendar/reactivity';
import { INPUT_SIGNAL_INSTANCE_SYMBOL } from '../../signals/input/input-instance.symbol';
import { INPUT_SIGNAL_SET_SYMBOL } from '../../signals/input/input-set.symbol';
import { MODEL_SIGNAL_INSTANCE_SYMBOL } from '../../signals/model/model-instance.symbol';
import { asQuerySignal } from '../../signals/query/query';
import type { SignalKind } from '../../types/devtools/signal-kind.type';

/**
 * The kinds of the getters by the prototype they share, read from a getter of each kind the first time one is needed:
 * `Signal` is installed by `loadSignals()`, after this module is evaluated.
 */
let kinds: ReadonlyMap<object | null, SignalKind> | undefined;

/**
 * Tells what created a signal, without reading it nor calling a function that is none.
 *
 * @param value - Any value.
 * @returns The kind of the signal, `undefined` when the value is not a signal, or is a proxy refusing to be read.
 */
export function getSignalKind(value: unknown): SignalKind | undefined {
  try {
    if (typeof value === 'function') {
      if (MODEL_SIGNAL_INSTANCE_SYMBOL in value) {
        return 'model';
      }

      if (INPUT_SIGNAL_INSTANCE_SYMBOL in value) {
        return 'input';
      }

      kinds ??= new Map<object | null, SignalKind>([
        [Object.getPrototypeOf(signal(0)), 'signal'],
        [Object.getPrototypeOf(computed(signal(0))), 'computed'],
        [Object.getPrototypeOf(writableComputed(signal(0))), 'writable'],
        [Object.getPrototypeOf(asQuerySignal(signal(0))), 'query'],
        [RESOURCE_PROTOTYPE, 'resource']
      ]);
      return kinds.get(Object.getPrototypeOf(value));
    }

    return value instanceof Signal.State ? 'state' : value instanceof Signal.Computed ? 'derived' : undefined;
  } catch {
    // A revoked proxy does not even give its prototype
    return undefined;
  }
}

/**
 * Gives the node of a signal in the graph, which `Signal.subtle` accepts.
 *
 * @param value - The signal.
 * @returns The node, `undefined` for a query, whose getter keeps it for itself, and for a value that is no signal.
 */
export function getSignalNode(value: unknown): Signal.State<unknown> | Signal.Computed<unknown> | undefined {
  switch (getSignalKind(value)) {
    case undefined:
    case 'query':
      return undefined;

    case 'state':
    case 'derived':
      return value as Signal.State<unknown>;

    default:
      return (value as (key: symbol) => Signal.State<unknown>)(NODE);
  }
}

/**
 * Reads a signal, untracked. A resource gives its status, its value and its error.
 *
 * @param value - The signal.
 * @returns What it holds.
 * @throws The error of a computed signal, or of a required query matching nothing.
 */
export function readSignal(value: unknown): unknown {
  const kind = getSignalKind(value);
  if (kind === 'resource') {
    const { status, value: held, error } = getSignalNode(value) as unknown as { readonly status: string, readonly value: unknown, readonly error: unknown };
    return error === undefined ? { status, value: held } : { status, value: held, error };
  }

  return untracked(() => kind === 'state' || kind === 'derived' ? (value as Signal.State<unknown>).get() : (value as () => unknown)());
}

/**
 * Tells whether the devtools can write a signal.
 *
 * @param value - The signal.
 * @returns `false` for a computed signal, a query, a resource and a value that is no signal.
 */
export function isWritableSignal(value: unknown): boolean {
  const kind = getSignalKind(value);
  return kind === 'signal' || kind === 'writable' || kind === 'input' || kind === 'model' || kind === 'state';
}

/**
 * Writes a signal, as its owner does: a model tells its parent, an input takes the value as it is, its `transform`
 * applied, until its template binds another one.
 *
 * @param value - The signal, one {@link isWritableSignal} accepts.
 * @param written - The value to write.
 */
export function writeSignal(value: unknown, written: unknown): void {
  const writable = value as { set(value: unknown, symbol?: symbol): void };
  getSignalKind(value) === 'input' ? writable.set(written, INPUT_SIGNAL_SET_SYMBOL) : writable.set(written);
}
