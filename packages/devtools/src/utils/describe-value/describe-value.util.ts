import { membersOf } from '@xaendar/internals/dom';
import type { CoreRuntime } from '../../types/runtime.type';
import type { ValueEntry, ValueView } from '../../types/value-view.type';
import { classNameOf } from '../class-name/class-name.util';

/**
 * The longest line of a value, and the longest name of a member, shown whole.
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
 * The longest JSON sent to be edited: a longer value is only shown.
 */
const MAX_JSON = 10_000;

/**
 * The line of a value that throws when it is read: a revoked proxy, or one whose handler refuses.
 */
const UNREADABLE = '(unreadable)';

/**
 * The names of the members of the objects described in one reading: listing the ones of a large object takes long, and its line,
 * its members and its JSON need them all.
 */
export type ListedNames = Map<object, readonly string[]>;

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
 * The first members of a value.
 */
type Members = {
  /**
   * How many members the value has.
   */
  readonly count: number;
  /**
   * The first ones.
   */
  readonly members: readonly Member[];
};

/**
 * Describes a value of the application for the panel, with its members when they are expanded. Nothing of the application
 * runs but the computed signals the value is or holds: a getter is named, never called.
 *
 * @param core - The runtime of the application, which reads its signals.
 * @param value - The value.
 * @param path - Its place, joined by {@link toKey}.
 * @param expanded - The places whose members the panel shows.
 * @param names - The names listed in the same reading.
 * @returns The description.
 */
export function describeValue(core: CoreRuntime, value: unknown, path: readonly string[], expanded: ReadonlySet<string>, names: ListedNames = new Map()): ValueView {
  if (core.getSignalKind(value)) {
    return describeSignal(core, value, path, expanded, names);
  }

  const type = value === null ? 'null' : typeof value;
  if (type !== 'object') {
    return { type, text: toText(value, core), expandable: false };
  }

  try {
    const open = expanded.has(toKey(path));
    const { count, members } = readMembers(value as object, open ? MAX_ENTRIES : 0, names);
    const view: ValueView = { type: value instanceof Error ? 'error' : 'object', text: toText(value, core, names), expandable: count > 0 };
    if (!count || !open) {
      return view;
    }

    const entries = members.map(({ name, value: held, getter }): ValueEntry => ({
      name,
      value: getter ? { type: 'function', text: '(getter)', expandable: false } : describeValue(core, held, [...path, name], expanded, names)
    }));
    return { ...view, entries, more: count - entries.length };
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
 * @param names - The names listed in the same reading.
 * @returns The description.
 */
function describeSignal(core: CoreRuntime, value: unknown, path: readonly string[], expanded: ReadonlySet<string>, names: ListedNames): ValueView {
  let held: unknown;
  try {
    held = core.readSignal(value);
  } catch (error) {
    return { type: 'error', text: toText(error, core), expandable: false };
  }

  // A signal holding a signal is shown as one, without looking for what it holds in turn
  return core.getSignalKind(held) ? { type: 'signal', text: toText(held, core), expandable: false } : describeValue(core, held, path, expanded, names);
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
    current = typeof current === 'object' && current ? readMembers(current, MAX_ENTRIES, new Map()).members.find(member => member.name === name)?.value : undefined;
  }

  return unwrap(core, current);
}

/**
 * Reads a signal, leaving any other value as it is.
 *
 * @param core - The runtime of the application.
 * @param value - The value.
 * @returns What the signal holds, the error of a computed one that throws, or the value.
 */
function unwrap(core: CoreRuntime, value: unknown): unknown {
  try {
    return core.getSignalKind(value) ? core.readSignal(value) : value;
  } catch (error) {
    return error;
  }
}

/**
 * Finds the members of an object: the elements of an array, typed ones included, the entries of a map and of a set, the
 * properties of the object itself. Only the ones asked for are read: a value may hold millions.
 *
 * @param value - The object.
 * @param limit - How many members to give.
 * @param listed - The names listed in the same reading, which the ones of this object join.
 * @returns The first members, and how many there are.
 */
function readMembers(value: object, limit: number, listed: ListedNames): Members {
  if (isList(value)) {
    return { count: value.length, members: Array.from({ length: Math.min(limit, value.length) }, (_member, index) => ({ name: String(index), value: value[index] })) };
  }

  if (value instanceof Set) {
    return { count: value.size, members: take(value as Set<unknown>, limit).map((held, index) => ({ name: String(index), value: held })) };
  }

  if (value instanceof Map) {
    return { count: value.size, members: take(value as Map<unknown, unknown>, limit).map(([key, held], index) => ({ name: typeof key === 'object' && key ? `#${index}` : cutName(String(key), index), value: held })) };
  }

  // The members of an element are the ones of the DOM: the browser shows them better
  if (value instanceof Node) {
    return { count: 0, members: [] };
  }

  let names = listed.get(value);
  if (!names) {
    listed.set(value, names = Object.getOwnPropertyNames(value));
  }

  return {
    count: names.length,
    members: names.slice(0, limit).map((written, index) => {
      const { value: held, get } = Object.getOwnPropertyDescriptor(value, written)!;
      const name = cutName(written, index);
      return get ? { name, value: undefined, getter: true } : { name, value: held as unknown };
    })
  };
}

/**
 * Cuts the name of a member, which may hold millions of characters: it is sent with the member and in the place of what the
 * member holds. A name cut has its index, which tells it from another one starting alike.
 *
 * @param name - The name.
 * @param index - The index of the member.
 * @returns The name, or its start.
 */
function cutName(name: string, index: number): string {
  return name.length > TEXT_LENGTH ? `${cut(name)} #${index}` : name;
}

/**
 * Reads the first values of an iterable. Its own loop: Safari has no `Iterator.prototype.take` before 18.4.
 *
 * @template Value - The type of the values.
 * @param values - The iterable.
 * @param limit - How many values to read.
 * @returns The values.
 */
function take<Value>(values: Iterable<Value>, limit: number): Value[] {
  const taken = new Array<Value>();
  for (const value of values) {
    if (taken.length === limit) {
      break;
    }

    taken.push(value);
  }

  return taken;
}

/**
 * Tells whether an object is an array, or a typed one: a `DataView` has no elements.
 *
 * @param value - The object.
 * @returns `true` when its elements are read by their index.
 */
function isList(value: object): value is ArrayLike<unknown> {
  return Array.isArray(value) || (ArrayBuffer.isView(value) && 'length' in value);
}

/**
 * Writes a value in one line, cut when it is long, without ever throwing: the recorder calls it in the `set` of the signals of the application.
 *
 * @param value - The value.
 * @param core - The runtime of the application, which tells its signals from its functions.
 * @param names - The names listed in the same reading.
 * @param nested - Whether it is a member of the value the line is about: an object is then its class alone.
 * @returns The line.
 */
export function toText(value: unknown, core: CoreRuntime, names: ListedNames = new Map(), nested = false): string {
  try {
    return cut(writeText(value, core, names, nested));
  } catch {
    return UNREADABLE;
  }
}

/**
 * Writes a value in one line, as {@link toText} does, not cut yet.
 *
 * @param value - The value.
 * @param core - The runtime of the application.
 * @param names - The names listed in the same reading.
 * @param nested - Whether an object is its class alone.
 * @returns The line.
 * @throws When the value refuses to be read.
 */
function writeText(value: unknown, core: CoreRuntime, names: ListedNames, nested: boolean): string {
  if (core.getSignalKind(value)) {
    return '(signal)';
  }

  switch (typeof value) {
    case 'string':
      // Cut before it is written too: it may hold millions of characters
      return JSON.stringify(value.slice(0, TEXT_LENGTH));

    case 'function': {
      // The name a proxy gives may be no text: the one of Comlink calls the worker when it is written
      const name: unknown = value.name;
      return typeof name === 'string' ? `ƒ ${name}()` : 'ƒ ()';
    }

    case 'bigint':
      return `${value}n`;

    case 'object':
      return value ? objectToText(value, core, names, nested) : 'null';

    default:
      return String(value);
  }
}

/**
 * Writes an object in one line.
 *
 * @param value - The object.
 * @param core - The runtime of the application.
 * @param names - The names listed in the same reading.
 * @param nested - Whether it is its class alone.
 * @returns The line.
 */
function objectToText(value: object, core: CoreRuntime, names: ListedNames, nested: boolean): string {
  if (Array.isArray(value)) {
    return `Array(${value.length})`;
  }

  if (value instanceof Map || value instanceof Set) {
    return `${value.constructor.name}(${value.size})`;
  }

  if (isList(value)) {
    return `${classNameOf(value)}(${value.length})`;
  }

  if (value instanceof Error) {
    return String(value);
  }

  if (value instanceof Date) {
    return isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString();
  }

  if (value instanceof Element) {
    return `<${membersOf(value).localName}>`;
  }

  if (value instanceof Node) {
    return value.nodeName;
  }

  const name = classNameOf(value);
  const prefix = name && name !== 'Object' ? `${name} ` : '';
  if (nested) {
    return prefix ? name! : '{…}';
  }

  const { count, members } = readMembers(value, PREVIEW_MEMBERS, names);
  const shown = members.map(({ name, value: held, getter }) => `${name}: ${getter ? '(getter)' : toText(held, core, names, true)}`);
  if (count > members.length) {
    shown.push('…');
  }

  return shown.length ? `${prefix}{ ${shown.join(', ')} }` : `${prefix}{}`;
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
 * @param read - Gives the value: a writable computed signal whose callback throws has none.
 * @param names - The names listed in the same reading.
 * @returns The JSON, `undefined` for a value JSON does not hold as it is, too long to be edited or refusing to be read.
 */
export function toJson(read: () => unknown, names: ListedNames = new Map()): string | undefined {
  try {
    const value = read();
    const json = isJson(value, 0, { left: MAX_JSON }, names) ? JSON.stringify(value) : undefined;
    return json && json.length <= MAX_JSON ? json : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Tells whether a value goes through JSON unchanged: plain objects and arrays of finite numbers, strings, booleans and
 * `null`. A value too long to be sent is not read to its end.
 *
 * @param value - The value.
 * @param depth - How deep it is, which ends a cycle.
 * @param budget - How many characters its JSON may still have, at least one for each value.
 * @param names - The names listed in the same reading.
 * @returns `true` when it does.
 */
function isJson(value: unknown, depth: number, budget: { left: number }, names: ListedNames): boolean {
  budget.left -= typeof value === 'string' ? value.length : 1;
  if (budget.left < 0) {
    return false;
  }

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
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) {
    return false;
  }

  const { count, members } = readMembers(value, MAX_ENTRIES, names);
  return count === members.length && members.every(member => !member.getter && isJson(member.value, depth + 1, budget, names));
}
