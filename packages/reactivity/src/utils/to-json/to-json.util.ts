/**
 * The `toJSON` of the getters of the signals: gives `JSON.stringify` the value, in place of nothing, as it gives for a function.
 *
 * N.B. Deliberate: it calls the `toJSON` of the value, as the one of a `Date`, of a `URL` or of a signal in the signal, which
 * `JSON.stringify` does not ask of what a `toJSON` returned: a date would be written as `{}`.
 *
 * @param this - The getter.
 * @param key - The key of the signal in the object written.
 * @returns What to write.
 */
export function toJson(this: () => unknown, key: string): unknown {
  const value = this() as { readonly toJSON?: unknown } | null | undefined;
  return typeof value?.toJSON === 'function' ? value.toJSON(key) : value;
}
