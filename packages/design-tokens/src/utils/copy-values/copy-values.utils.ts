/**
 * The longest text the engine always copies when it is taken out of another one: a longer one is a view of the whole.
 */
const COPIED_LENGTH = 12;

/**
 * Copies what was read of a text, to be kept without it: a value taken out of a file holds the whole file in memory. The same
 * text is copied once, however many times it is found, as the selector of a rule with thousands of declarations.
 *
 * @param value - What was read: texts, and the arrays, the maps and the objects holding them.
 * @param texts - The texts copied so far.
 * @returns The copy.
 */
export function copyValues<T>(value: T, texts?: Map<string, string>): T;
export function copyValues(value: unknown, texts = new Map<string, string>()): unknown {
  if (typeof value === 'string') {
    if (value.length <= COPIED_LENGTH) {
      return value;
    }

    let copy = texts.get(value);
    if (copy === undefined) {
      copy = Buffer.from(value).toString();
      texts.set(copy, copy);
    }

    return copy;
  }

  if (Array.isArray(value)) {
    return value.map(item => copyValues(item, texts));
  }

  if (value instanceof Map) {
    return new Map(Array.from(value, entry => copyValues(entry, texts)));
  }

  return value instanceof Object ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copyValues(item, texts)])) : value;
}
