import type { RouteRecord } from '../../models/route-record/route-record.model';
import { sameList } from '../equality/equality.utils';

/**
 * The key of the transfer state of a page rendered on the server holding what its router preloaded (see `Transfer`).
 */
export const TRANSFER_KEY = 'xaendar.router';

/**
 * The attribute of the `<script type="application/json">` holding the transfer state `@xaendar/ssr` writes.
 *
 * N.B. Deliberate: the literal of core's `_TRANSFER_STATE_ATTRIBUTE`, written again so that the router never imports
 * core. The router writes only plain JSON there, which core writes as it is, so it reads it with `JSON.parse`.
 */
const STATE_SELECTOR = 'script[type="application/json"][data-xd-state]';

/**
 * How many objects and arrays a value transferred nests one in the other. Checking and serializing a value recurse: one
 * nested deeper (replies to replies, written by anyone) would exhaust the stack, and with it the page, while the
 * browser gets it all the same by running the preload.
 */
const MAX_DEPTH = 500;

/**
 * What the server preloaded for the URL of a page, which the browser reuses at its first navigation instead of running
 * the preloads again: the URL, the routes matched and their values.
 */
export type Transfer = {
  /**
   * The base of the page, the folder of its `<base href>`.
   */
  readonly base: string;
  /**
   * The path, from the base.
   */
  readonly path: string;
  /**
   * The query, `?` included.
   */
  readonly search: string;
  /**
   * The routes matched, outermost first, each one by its index among the routes of its parent (the table for the
   * outermost).
   */
  readonly records: readonly number[];
  /**
   * The values each route matched preloaded, `null` for none.
   */
  readonly preloads: readonly (Readonly<Record<string, unknown>> | null)[];
};

/**
 * Makes what the server transfers to the browser, when the values preloaded are plain JSON: the browser reads it with
 * `JSON.parse`, so a `Date`, a `Map` or `undefined` would come back as another value.
 *
 * @param roots - The records of the table.
 * @param base - The base of the page.
 * @param path - The path, from the base.
 * @param search - The query.
 * @param records - The records matched, outermost first.
 * @param preloads - The values the records preloaded.
 * @returns What to transfer, `undefined` when a value preloaded is not plain JSON or is nested too deep, with a
 *   warning.
 */
export function toTransfer(roots: readonly RouteRecord[], base: string, path: string, search: string, records: readonly RouteRecord[], preloads: ReadonlyMap<RouteRecord, Readonly<Record<string, unknown>>>): Transfer | undefined {
  const values = records.map(record => preloads.get(record) ?? null);
  if (!values.every(value => isPlainJson(value, new Set()))) {
    console.warn(`@xaendar/router: the values preloaded for ${path} are not plain JSON (a Date, a Map, undefined, an instance of a class or a key starting with $) or are nested more than ${MAX_DEPTH} levels deep: the browser runs the preloads again`);
    return undefined;
  }

  return { base, path, search, records: indexesOf(roots, records), preloads: values };
}

/**
 * Reads what the server transferred of its navigation in the transfer state of the page.
 *
 * @param owner - The document of the page.
 * @returns What the server transferred, `undefined` for nothing.
 */
export function readTransfer(owner: Document): Transfer | undefined {
  for (const script of owner.querySelectorAll(STATE_SELECTOR)) {
    const state = JSON.parse(script.textContent!) as Record<string, unknown> | null;
    if (state && Object.hasOwn(state, TRANSFER_KEY)) {
      return state[TRANSFER_KEY] as Transfer;
    }
  }

  return undefined;
}

/**
 * Names records by their indexes: the server and the browser hold the same table, never the same records.
 *
 * @param roots - The records of the table.
 * @param records - The records matched, outermost first.
 * @returns The index of each record among the records of its parent.
 */
function indexesOf(roots: readonly RouteRecord[], records: readonly RouteRecord[]): number[] {
  return records.map(record => (record.parent?.children ?? roots).indexOf(record));
}

/**
 * Tells whether a value is JSON read back as it is: `null`, a string, a boolean, a finite number other than `-0`, an
 * array or a plain object of such values, no key starting with `$` (which core's serialization escapes) nor symbol
 * key (which it refuses), nested at most {@link MAX_DEPTH} levels.
 *
 * @param value - The value.
 * @param ancestors - The objects containing it.
 * @returns Whether it is.
 */
function isPlainJson(value: unknown, ancestors: Set<object>): boolean {
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return true;
    case 'number':
      return Number.isFinite(value) && !Object.is(value, -0);
    case 'object':
      break;
    default:
      return false;
  }

  if (value === null) {
    return true;
  }

  if (ancestors.has(value) || ancestors.size === MAX_DEPTH) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value) as unknown;
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null || Object.getOwnPropertySymbols(value).length) {
    return false;
  }

  ancestors.add(value);
  const plain = Array.isArray(value)
    ? value.every(item => isPlainJson(item, ancestors))
    : Object.entries(value).every(([key, item]) => !key.startsWith('$') && isPlainJson(item, ancestors));
  ancestors.delete(value);
  return plain;
}

/**
 * Gives the values the server preloaded for the first URL of the browser, which the router shows instead of running the
 * preloads again: only when the page transferred them for the same base, path and query, and for the routes the guards
 * of the browser let match.
 *
 * @param roots - The records of the table.
 * @param base - The base of the application.
 * @param path - The path of the first URL, from the base.
 * @param search - Its query, `?` included.
 * @param records - The records matched, outermost first.
 * @returns The values preloaded, by record, `undefined` to run the preloads.
 */
export function preloadedByServer(roots: readonly RouteRecord[], base: string, path: string, search: string, records: readonly RouteRecord[]): ReadonlyMap<RouteRecord, Readonly<Record<string, unknown>>> | undefined {
  const transfer = readTransfer(document);
  if (!transfer || transfer.base !== base || transfer.path !== path || transfer.search !== search || !sameList(indexesOf(roots, records), transfer.records)) {
    return undefined;
  }

  const preloads = new Map<RouteRecord, Readonly<Record<string, unknown>>>();
  records.forEach((record, i) => {
    const values = transfer.preloads[i];
    if (values) {
      preloads.set(record, values);
    }
  });
  return preloads;
}
