import type { CoreRuntime } from '../../types/runtime.type';
import type { ValueEntry, ValueView } from '../../types/value-view.type';
import { classNameOf } from '../class-name/class-name.util';

/**
 * The longest string shown whole.
 */
const TEXT_LENGTH = 200;

/**
 * How many members the line of an object names.
 */
const PREVIEW_MEMBERS = 4;

/**
 * How many members of a value are sent.
 */
const MAX_ENTRIES = 100;

/**
 * The line of a value that throws when it is read: a revoked proxy, or one whose handler refuses.
 */
const UNREADABLE = '(unreadable)';

/**
 * A member of a value: its name, and what it holds or why it is not read.
 */
type Member = {
  /**
   * The name.
   */
  readonly name: string;
  /**
   * The value.
   */
  readonly value: unknown;
  /**
   * Whether it is a getter, never called.
   */
  readonly getter?: boolean;
};

/**
 * Describes a value of the application for the panel, with its members when they are expanded. Nothing of the application
 * runs but the computed signals the value is or holds: a getter is named, never called.
 *
 * @param core - The runtime of the application, which reads its signals.
 * @param value - The value.
 * @param path - Its place, joined by {@link toKey}.
 * @param expanded - The places whose members the panel shows.
 * @returns The description.
 */
export function describeValue(core: CoreRuntime, value: unknown, path: readonly string[], expanded: ReadonlySet<string>): ValueView {
  if (core.getSignalKind(value)) {
    return describeSignal(core, value, path, expanded);
  }

  const type = value === null ? 'null' : typeof value;
  if (type !== 'object') {
    return { type, text: toText(value, core), expandable: false };
  }

  try {
    const members = membersOf(value as object);
    const view: ValueView = { type: value instanceof Error ? 'error' : 'object', text: toText(value, core), expandable: members.length > 0 };
    if (!members.length || !expanded.has(toKey(path))) {
      return view;
    }

    const entries = members.slice(0, MAX_ENTRIES).map(({ name, value: held, getter }): ValueEntry => ({
      name,
      value: getter ? { type: 'function', text: '(getter)', expandable: false } : describeValue(core, held, [...path, name], expanded)
    }));
    return { ...view, entries, more: members.length - entries.length };
  } catch {
    // A proxy, or a wrapper of another realm, refusing to be read
    return { type: 'object', text: UNREADABLE, expandable: false };
  }
}

/**
 * Describes a signal by the value it holds, its error for a computed one that throws.
 *
 * @param core - The runtime of the application.
 * @param value - The signal.
 * @param path - Its place.
 * @param expanded - The places whose members the panel shows.
 * @returns The description.
 */
function describeSignal(core: CoreRuntime, value: unknown, path: readonly string[], expanded: ReadonlySet<string>): ValueView {
  let held: unknown;
  try {
    held = core.readSignal(value);
  } catch (error) {
    return { type: 'error', text: toText(error, core), expandable: false };
  }

  // A signal holding a signal is shown as one, without looking for what it holds in turn
  return core.getSignalKind(held) ? { type: 'signal', text: toText(held, core), expandable: false } : describeValue(core, held, path, expanded);
}

/**
 * Joins a place into the key of a set.
 *
 * @param path - The place.
 * @returns The key.
 */
export function toKey(path: readonly string[]): string {
  return JSON.stringify(path);
}

/**
 * Follows a place from a value: the member of an object, the element of an array, the entry of a map or of a set.
 *
 * @param core - The runtime of the application.
 * @param value - The value.
 * @param path - The names of the members.
 * @returns What is there, `undefined` when nothing is.
 */
export function readPath(core: CoreRuntime, value: unknown, path: readonly string[]): unknown {
  let current = value;
  for (const name of path) {
    current = unwrap(core, current);
    current = typeof current === 'object' && current ? membersOf(current).find(member => member.name === name)?.value : undefined;
  }

  return unwrap(core, current);
}

/**
 * Reads a signal, leaving any other value as it is.
 *
 * @param core - The runtime of the application.
 * @param value - The value.
 * @returns What the signal holds, or the value.
 */
function unwrap(core: CoreRuntime, value: unknown): unknown {
  return core.getSignalKind(value) ? core.readSignal(value) : value;
}

/**
 * Finds the members of an object: the elements of an array, the entries of a map and of a set, the properties of the
 * object itself.
 *
 * @param value - The object.
 * @returns The members.
 */
function membersOf(value: object): Member[] {
  if (Array.isArray(value) || value instanceof Set) {
    return Array.from(value as Iterable<unknown>, (held, index) => ({ name: String(index), value: held }));
  }

  if (value instanceof Map) {
    return Array.from(value as Map<unknown, unknown>, ([key, held], index) => ({ name: typeof key === 'object' && key ? `#${index}` : String(key), value: held }));
  }

  // The members of an element are the ones of the DOM: the browser shows them better
  if (value instanceof Node) {
    return [];
  }

  return Object.entries(Object.getOwnPropertyDescriptors(value)).map(([name, { value: held, get }]) => get ? { name, value: undefined, getter: true } : { name, value: held });
}

/**
 * Writes a value in one line, without ever throwing: the recorder calls it in the `set` of the signals of the application.
 *
 * @param value - The value.
 * @param core - The runtime of the application, which tells its signals from its functions.
 * @param nested - Whether it is a member of the value the line is about: an object is then its class alone.
 * @returns The line.
 */
export function toText(value: unknown, core: CoreRuntime, nested = false): string {
  try {
    return writeText(value, core, nested);
  } catch {
    return UNREADABLE;
  }
}

/**
 * Writes a value in one line, as {@link toText} does.
 *
 * @param value - The value.
 * @param core - The runtime of the application.
 * @param nested - Whether an object is its class alone.
 * @returns The line.
 * @throws When the value refuses to be read.
 */
function writeText(value: unknown, core: CoreRuntime, nested: boolean): string {
  if (core.getSignalKind(value)) {
    return '(signal)';
  }

  switch (typeof value) {
    case 'string':
      return cut(JSON.stringify(value));

    case 'function': {
      // The name a proxy gives may be no text: the one of Comlink calls the worker when it is written
      const name: unknown = value.name;
      return typeof name === 'string' ? `ƒ ${name}()` : 'ƒ ()';
    }

    case 'bigint':
      return `${value}n`;

    case 'object':
      return value ? objectToText(value, core, nested) : 'null';

    default:
      return String(value);
  }
}

/**
 * Writes an object in one line.
 *
 * @param value - The object.
 * @param core - The runtime of the application.
 * @param nested - Whether it is its class alone.
 * @returns The line.
 */
function objectToText(value: object, core: CoreRuntime, nested: boolean): string {
  if (Array.isArray(value)) {
    return `Array(${value.length})`;
  }

  if (value instanceof Map || value instanceof Set) {
    return `${value.constructor.name}(${value.size})`;
  }

  if (value instanceof Error) {
    return cut(String(value));
  }

  if (value instanceof Date) {
    return isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString();
  }

  if (value instanceof Element) {
    return `<${value.localName}>`;
  }

  if (value instanceof Node) {
    return value.nodeName;
  }

  const name = classNameOf(value);
  const prefix = name && name !== 'Object' ? `${name} ` : '';
  if (nested) {
    return prefix ? name! : '{…}';
  }

  const members = membersOf(value);
  const shown = members.slice(0, PREVIEW_MEMBERS).map(({ name, value: held, getter }) => `${name}: ${getter ? '(getter)' : toText(held, core, true)}`);
  if (members.length > PREVIEW_MEMBERS) {
    shown.push('…');
  }

  return cut(shown.length ? `${prefix}{ ${shown.join(', ')} }` : `${prefix}{}`);
}

/**
 * Cuts a long line.
 *
 * @param text - The line.
 * @returns The line, or its start.
 */
function cut(text: string): string {
  return text.length > TEXT_LENGTH ? `${text.slice(0, TEXT_LENGTH - 1)}…` : text;
}

/**
 * Writes a value as the JSON the panel edits.
 *
 * @param value - The value.
 * @returns The JSON, `undefined` for a value JSON does not hold as it is, or refusing to be read.
 */
export function toJson(value: unknown): string | undefined {
  try {
    return isJson(value, 0) ? JSON.stringify(value) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Tells whether a value goes through JSON unchanged: plain objects and arrays of finite numbers, strings, booleans and
 * `null`.
 *
 * @param value - The value.
 * @param depth - How deep it is, which ends a cycle.
 * @returns `true` when it does.
 */
function isJson(value: unknown, depth: number): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return true;
  }

  if (typeof value === 'number') {
    return Number.isFinite(value);
  }

  if (typeof value !== 'object' || depth > 5) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value) as object | null;
  const members = membersOf(value);
  return (Array.isArray(value) || prototype === Object.prototype || prototype === null) && members.length <= MAX_ENTRIES && members.every(member => !member.getter && isJson(member.value, depth + 1));
}
