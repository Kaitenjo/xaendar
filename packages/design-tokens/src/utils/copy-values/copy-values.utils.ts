/**
 * The longest text the engine always copies when it is taken out of another one: a longer one is a view of the whole.
 */
const COPIED_LENGTH = 12;

/**
 * Copies what was read of a text, to be kept without it: a value taken out of a file holds the whole file in memory. The same
 * text and the same array are copied once, however many times they are found, as the rules holding thousands of declarations.
 *
 * @param value - What was read: texts, and the arrays, the maps and the objects holding them.
 * @param copies - The texts and the arrays copied so far, by what they were copied from.
 * @returns The copy.
 */
export function copyValues<T>(value: T, copies?: Map<unknown, unknown>): T;
export function copyValues(value: unknown, copies = new Map<unknown, unknown>()): unknown {
  if (typeof value === 'string') {
    if (value.length <= COPIED_LENGTH) {
      return value;
    }

    let copy = copies.get(value);
    if (copy === undefined) {
      copy = Buffer.from(value).toString();
      copies.set(copy, copy);
    }

    return copy;
  }

  if (Array.isArray(value)) {
    let copy = copies.get(value);
    if (!copy) {
      copy = value.map(item => copyValues(item, copies));
      copies.set(value, copy);
    }

    return copy;
  }

  if (value instanceof Map) {
    return new Map(Array.from(value, entry => copyValues(entry, copies)));
  }

  return value instanceof Object ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copyValues(item, copies)])) : value;
}
