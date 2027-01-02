import type { FormValidator } from '../../types/form-validator.type';
import type { ValueOrGetter } from '../../types/value-or-getter.type';

/**
 * The addresses the HTML specification accepts for a field of type `email`, as the browser and Angular check them.
 */
const EMAIL = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

/**
 * Reads a limit, a pattern: given as it is, or by a function to follow the signals it reads.
 *
 * @param value - The value, or the function giving it.
 * @returns The value.
 */
function read<Value>(value: ValueOrGetter<Value>): Value {
  return typeof value === 'function' ? (value as () => Value)() : value;
}

/**
 * Tells whether a value is empty, as Angular's validators take it: nothing, an empty text, an empty array or `FileList`,
 * an empty `Set` or `Map`. Read by their kind, never by a `length` or a `size` any object may have: a `File` of zero
 * bytes, a function without parameters or an object holding `size: 0` are values.
 *
 * @param value - The value.
 * @returns `true` when it is empty.
 */
export function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined) {
    return true;
  }

  if (typeof value === 'string' || Array.isArray(value) || isFileList(value)) {
    return value.length === 0;
  }

  return (value instanceof Set || value instanceof Map) && value.size === 0;
}

/**
 * Tells whether a value is the `FileList` of a file field, where the DOM has one (not on the server).
 *
 * @param value - The value.
 * @returns `true` for a `FileList`.
 */
function isFileList(value: unknown): value is FileList {
  return typeof FileList === 'function' && value instanceof FileList;
}

/**
 * Reads the length of a text, an array or a `FileList`, by their kind as {@link isEmpty} does: the `length` of another
 * object, as the parameters of a function, is not one.
 *
 * @param value - The value.
 * @returns Its length, `undefined` for another value.
 */
function lengthOf(value: unknown): number | undefined {
  return typeof value === 'string' || Array.isArray(value) || isFileList(value) ? value.length : undefined;
}

/**
 * Reads a value as a number, as Angular's `min` and `max` do.
 *
 * @param value - The value.
 * @returns The number, `undefined` when the value is empty or not a number.
 */
function toNumber(value: unknown): number | undefined {
  if (isEmpty(value)) {
    return undefined;
  }

  const number = typeof value === 'number' ? value : parseFloat(String(value));
  return Number.isNaN(number) ? undefined : number;
}

/**
 * Requires a value: it is missing when it is `null`, `undefined`, an empty text, an empty array or `FileList`, an empty
 * `Set` or an empty `Map`. A text of spaces counts as present, and so do `0`, `false` and any other object (a `File` of
 * zero bytes too), as in Angular. Sets `valueMissing`.
 *
 * @param message - The message of the error.
 * @returns The validator.
 */
export function required(message = 'This field is required.'): FormValidator {
  return value => isEmpty(value) ? { valueMissing: message } : undefined;
}

/**
 * Requires a value to be `true`, as a checkbox accepting the terms. Sets `valueMissing`.
 *
 * @param message - The message of the error.
 * @returns The validator.
 */
export function requiredTrue(message = 'This field must be checked.'): FormValidator {
  return value => value === true ? undefined : { valueMissing: message };
}

/**
 * Requires a text or a list to be at least that long. An empty value passes: combine it with {@link required}. Sets
 * `tooShort`.
 *
 * @param length - The minimum length, or a function giving it.
 * @param message - The message of the error, the length by default.
 * @returns The validator.
 */
export function minLength(length: ValueOrGetter<number>, message?: string): FormValidator {
  return value => {
    const actual = lengthOf(value);
    const minimum = read(length);
    return actual !== undefined && actual > 0 && actual < minimum ? { tooShort: message ?? `The length must be at least ${minimum}.` } : undefined;
  };
}

/**
 * Requires a text or a list to be at most that long. Sets `tooLong`.
 *
 * @param length - The maximum length, or a function giving it.
 * @param message - The message of the error, the length by default.
 * @returns The validator.
 */
export function maxLength(length: ValueOrGetter<number>, message?: string): FormValidator {
  return value => {
    const actual = lengthOf(value);
    const maximum = read(length);
    return actual !== undefined && actual > maximum ? { tooLong: message ?? `The length must be at most ${maximum}.` } : undefined;
  };
}

/**
 * Requires a number to be at least that. An empty value, or one that is not a number, passes: combine it with
 * {@link required}. Sets `rangeUnderflow`.
 *
 * @param limit - The minimum, or a function giving it.
 * @param message - The message of the error, the minimum by default.
 * @returns The validator.
 */
export function min(limit: ValueOrGetter<number>, message?: string): FormValidator {
  return value => {
    const actual = toNumber(value);
    const minimum = read(limit);
    return actual !== undefined && actual < minimum ? { rangeUnderflow: message ?? `The value must be at least ${minimum}.` } : undefined;
  };
}

/**
 * Requires a number to be at most that. An empty value, or one that is not a number, passes. Sets `rangeOverflow`.
 *
 * @param limit - The maximum, or a function giving it.
 * @param message - The message of the error, the maximum by default.
 * @returns The validator.
 */
export function max(limit: ValueOrGetter<number>, message?: string): FormValidator {
  return value => {
    const actual = toNumber(value);
    const maximum = read(limit);
    return actual !== undefined && actual > maximum ? { rangeOverflow: message ?? `The value must be at most ${maximum}.` } : undefined;
  };
}

/**
 * Requires a text to match a pattern. A text pattern is read as the `pattern` of a field reads it: it must match the
 * whole value, compiled with the `v` flag (`\p{Lu}`, set operations), and a pattern the flag rejects (`[(]`) lets any
 * value pass, as a field ignores it. A regular expression is used as it is, anchored or not, and its `lastIndex` is reset
 * so a global one gives the same answer each time. An empty value passes. Sets `patternMismatch`.
 *
 * @param expected - The pattern, or a function giving it.
 * @param message - The message of the error.
 * @returns The validator.
 */
export function pattern(expected: ValueOrGetter<RegExp | string>, message = 'The value does not match the expected format.'): FormValidator {
  return value => {
    if (isEmpty(value)) {
      return undefined;
    }

    const source = read(expected);
    const expression = typeof source === 'string' ? toFieldPattern(source) : source;
    if (!expression) {
      return undefined;
    }

    expression.lastIndex = 0;
    return expression.test(String(value)) ? undefined : { patternMismatch: message };
  };
}

/**
 * Compiles a text pattern as a field compiles its `pattern`: anchored, with the `v` flag.
 *
 * @param source - The pattern.
 * @returns The regular expression, `undefined` for a pattern the `v` flag rejects, which a field ignores.
 */
function toFieldPattern(source: string): RegExp | undefined {
  try {
    return new RegExp(`^(?:${source})$`, 'v');
  } catch {
    return undefined;
  }
}

/**
 * Requires a text to be an email address, as the HTML specification defines it. An empty value passes. Sets
 * `typeMismatch`.
 *
 * @param message - The message of the error.
 * @returns The validator.
 */
export function email(message = 'Enter a valid email address.'): FormValidator {
  return value => isEmpty(value) || EMAIL.test(String(value)) ? undefined : { typeMismatch: message };
}
