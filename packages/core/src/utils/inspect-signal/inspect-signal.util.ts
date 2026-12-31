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
 * @returns The node, `undefined` for a query of the templates passed as content, which never change, and for a value that is no
 *   signal.
 */
export function getSignalNode(value: unknown): Signal.State<unknown> | Signal.Computed<unknown> | undefined {
  switch (getSignalKind(value)) {
    case undefined:
      return undefined;

    case 'query':
      return findQueryNode(value as () => unknown);

    case 'state':
    case 'derived':
      return value as Signal.State<unknown>;

    default:
      return (value as (key: symbol) => Signal.State<unknown>)(NODE);
  }
}

/**
 * What a writable computed signal keeps in its node: the signals it runs with, which the application does not know.
 */
type WritableNode = Signal.Computed<unknown> & {
  /**
   * The signal set at every write.
   */
  readonly written: Signal.State<undefined>;
  /**
   * The signal running the callback, once a value was set.
   */
  readonly source: Signal.Computed<unknown> | undefined;
};

/**
 * Gives the signals a node read in its last run: the ones its callback read for a writable computed signal, without the ones
 * it runs with.
 *
 * @param node - The node of an effect or of a computed signal.
 * @returns The nodes of the signals.
 */
export function getSources(node: Signal.Computed<unknown>): (Signal.State<unknown> | Signal.Computed<unknown>)[] {
  const sources = Signal.subtle.introspectSources(node);
  if (!('written' in node)) {
    return sources;
  }

  const { written, source } = node as WritableNode;
  return sources.flatMap(read => read === written ? [] : read === source ? Signal.subtle.introspectSources(source) : read);
}

/**
 * Gives the node the application knows for one reading a signal: a writable computed signal for the one running its callback.
 *
 * @param reader - The node, one `Signal.subtle.introspectSinks` gives.
 * @returns The node of the writable computed signal, or the one given.
 */
export function getReader(reader: Signal.Computed<unknown>): Signal.Computed<unknown> {
  return (Signal.subtle.introspectSinks(reader) as WritableNode[]).find(({ source }) => source === reader) ?? reader;
}

/**
 * Finds the node of a query, which its getter keeps for itself to save memory: it is the only signal the getter reads.
 *
 * @param query - The query.
 * @returns The node, `undefined` when the query reads no signal.
 */
function findQueryNode(query: () => unknown): Signal.State<unknown> | undefined {
  const reader = new Signal.Computed(() => {
    try {
      query();
    } catch {
      // A required query matching nothing, whose signal was read all the same
    }
  });
  untracked(() => reader.get());
  return Signal.subtle.introspectSources(reader)[0] as Signal.State<unknown> | undefined;
}

/**
 * What the node of a signal holds in fields of its own, its value in the graph being always `undefined`: the one of a
 * resource, of a writable computed signal, of a signal following another source.
 */
type ValueFields = {
  /**
   * The value.
   */
  readonly value: unknown;
  /**
   * The error of a resource, or of the source followed.
   */
  readonly error?: unknown;
  /**
   * The status of a resource, which the other nodes do not have.
   */
  readonly status?: string;
  /**
   * Whether the source followed gave its error last.
   */
  readonly failed?: boolean;
};

/**
 * Reads the value a node holds in its fields.
 *
 * @param node - The node.
 * @returns The status, the value and the error of a resource, the value or the error of any other.
 */
function readFields({ status, value, error, failed }: ValueFields): unknown {
  if (status === undefined) {
    return failed ? error : value;
  }

  return error === undefined ? { status, value } : { status, value, error };
}

/**
 * The signal a writable computed signal sets at every write, with what tells the devtools of it.
 */
type WrittenState = {
  /**
   * The node of the writable computed signal.
   */
  readonly writes: object;
  /**
   * What tells whether two of its values are the same.
   */
  readonly equals: (previous: unknown, next: unknown) => boolean;
  /**
   * The value being replaced.
   */
  readonly previous: unknown;
  /**
   * Whether its readers were given the error of its callback, not the value being replaced.
   */
  readonly failed?: boolean;
};

/**
 * What a write gave a signal (see {@link readWritten}).
 */
export type Written = {
  /**
   * The node of the signal.
   */
  readonly node: object;
  /**
   * What the signal holds.
   */
  readonly value: unknown;
  /**
   * Whether it held the same already.
   */
  readonly unchanged: boolean;
};

/**
 * Tells whether a writable computed signal is written with the value it holds, for its own `equals`: the signals it may read are
 * no dependency of the effect writing.
 *
 * @param written - The signal it sets, while it is set.
 * @param value - The value written.
 * @returns `true` when nothing changes for its readers, `false` also after an error of its callback and for values its `equals`
 *   refuses, such as the first one.
 */
function isUnchanged({ equals, previous, failed }: WrittenState, value: unknown): boolean {
  try {
    return !failed && untracked(() => equals(previous, value));
  } catch {
    return false;
  }
}

/**
 * Reads what a write gave a signal whose value is not in the node written: a resource, a signal following another source,
 * and a writable computed signal, whose writes set a signal of its own.
 *
 * @param written - The node whose `set` was called.
 * @returns The node of the signal and what it holds, `undefined` when the node written holds the value itself.
 */
export function readWritten(written: object): Written | undefined {
  if ('writes' in written) {
    const { writes: node } = written as WrittenState;
    const { value } = node as ValueFields;
    return { node, value, unchanged: isUnchanged(written as WrittenState, value) };
  }

  return Object.hasOwn(written, 'value') ? { node: written, value: readFields(written as ValueFields), unchanged: false } : undefined;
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
    return readFields(getSignalNode(value) as unknown as ValueFields);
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
