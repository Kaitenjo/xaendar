/**
 * The attributes the browser reads together with others of their element as soon as they are written, by the tag name of
 * the element, in the order they are to be written, each one with the ones it has to be written after: the names are in
 * lower case.
 *
 * The `value` of an `<input type="range">` is brought within its limits when it is written, and stays there once they
 * change.
 */
export const LATE_ATTRIBUTES: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>> = new Map([
  ['input', new Map([['value', new Set(['type', 'min', 'max', 'step'])]])]
]);
