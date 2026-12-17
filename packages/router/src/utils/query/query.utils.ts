import type { QueryHandling } from '../../types/query-handling.type';
import type { QueryInput } from '../../types/query-input.type';

/**
 * Makes the query of a navigation from the current one, the target's and the `query` option (see {@link QueryHandling}).
 *
 * @param current - The current query, read only by `merge` and `preserve`.
 * @param target - The query of the target.
 * @param query - The parameters of the `query` option, winning over the target's.
 * @param handling - How the query is made, `replace` by default.
 * @returns The query of the navigation, a new object.
 */
export function resolveQuery(current: URLSearchParams | undefined, target: URLSearchParams, query: QueryInput | undefined, handling: QueryHandling = 'replace'): URLSearchParams {
  if (handling === 'preserve') {
    return new URLSearchParams(current);
  }

  let result: URLSearchParams;
  if (handling === 'merge') {
    result = new URLSearchParams(current);
    target.forEach((_, name) => result.delete(name));
    target.forEach((value, name) => result.append(name, value));
  } else {
    result = new URLSearchParams(target);
  }

  for (const name in query) {
    const value = query[name];
    result.delete(name);
    if (value === null || value === undefined) {
      continue;
    }

    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        result.append(name, String(value[i]));
      }
    } else {
      result.append(name, String(value));
    }
  }

  return result;
}

/**
 * Reads the first value of each parameter of a query.
 *
 * @param search - The query, with or without its `?`.
 * @returns The value of each parameter, the first for a repeated one.
 */
export function firstValues(search: string): Readonly<Record<string, string>> {
  // no prototype: a parameter named `constructor` or `__proto__` is a value as any other
  const values = Object.create(null) as Record<string, string>;
  new URLSearchParams(search).forEach((value, name) => {
    values[name] ??= value;
  });
  return values;
}

/**
 * Reads every value of each parameter of a query.
 *
 * @param search - The query, with or without its `?`.
 * @returns The values of each parameter, in order.
 */
export function allValues(search: string): Readonly<Record<string, readonly string[]>> {
  const values = Object.create(null) as Record<string, string[]>;
  new URLSearchParams(search).forEach((value, name) => {
    (values[name] ??= []).push(value);
  });
  return values;
}
