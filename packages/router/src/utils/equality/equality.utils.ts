/**
 * Tells whether two records hold the same keys with the same values, compared with `Object.is`.
 *
 * @param a - A record.
 * @param b - Another record.
 * @returns Whether they are equal.
 */
export function sameRecord(a: Readonly<Record<string, unknown>>, b: Readonly<Record<string, unknown>>): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) {
    return false;
  }

  for (let i = 0; i < keys.length; i++) {
    if (!Object.hasOwn(b, keys[i]) || !Object.is(a[keys[i]], b[keys[i]])) {
      return false;
    }
  }

  return true;
}

/**
 * Tells whether two lists hold the same elements in the same order, compared with `Object.is`.
 *
 * @param a - A list.
 * @param b - Another list.
 * @returns Whether they are equal.
 */
export function sameList(a: readonly unknown[], b: readonly unknown[]): boolean {
  if (a.length !== b.length) {
    return false;
  }

  for (let i = 0; i < a.length; i++) {
    if (!Object.is(a[i], b[i])) {
      return false;
    }
  }

  return true;
}

/**
 * Tells whether two records of lists hold the same keys with equal lists.
 *
 * @param a - A record.
 * @param b - Another record.
 * @returns Whether they are equal.
 */
export function sameListRecord(a: Readonly<Record<string, readonly unknown[]>>, b: Readonly<Record<string, readonly unknown[]>>): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) {
    return false;
  }

  for (let i = 0; i < keys.length; i++) {
    if (!Object.hasOwn(b, keys[i]) || !sameList(a[keys[i]], b[keys[i]])) {
      return false;
    }
  }

  return true;
}
