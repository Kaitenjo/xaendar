/**
 * Returns the value a map holds for a key, after giving the key the value computed for it when the map does not have it,
 * as the `getOrInsertComputed` of `Map` does, which Node 22 and 24 and many browsers lack.
 *
 * @template Key - The type of the keys.
 * @template Value - The type of the values.
 * @param map - The map, changed in place when it does not have the key.
 * @param key - The key to look for.
 * @param compute - Creates the value of the key, called only when the map does not have it.
 * @returns The value the map holds for the key.
 */
export function getOrInsertComputed<Key, Value>(map: Map<Key, Value>, key: Key, compute: (key: Key) => NoInfer<Value>): Value {
  const found = map.get(key);
  // A key may hold undefined: only then does the map have to tell whether it has the key
  if (found !== undefined || map.has(key)) {
    return found as Value;
  }

  const value = compute(key);
  map.set(key, value);
  return value;
}
