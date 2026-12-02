/**
 * Installs `getOrInsert` and `getOrInsertComputed` of `Map` and `WeakMap` (ES2026 upsert) where the runtime lacks them,
 * so that the specs run on a Node older than the 26 `engines` asks for. Loaded by `vitest.config.ts`, for the plugins
 * running in its process, and as a setup file of every spec; by the `xd` script of `src/docs`, for its specs. A no-op
 * on Node 26: the packages never import it.
 */
for (const { prototype } of [Map, WeakMap]) {
  const collection = prototype as unknown as Map<unknown, unknown>;
  if (!('getOrInsert' in collection)) {
    Object.defineProperty(collection, 'getOrInsert', {
      configurable: true,
      writable: true,
      value: function getOrInsert(this: Map<unknown, unknown>, key: unknown, value: unknown): unknown {
        if (!this.has(key)) {
          this.set(key, value);
        }

        return this.get(key);
      }
    });
  }

  if (!('getOrInsertComputed' in collection)) {
    Object.defineProperty(collection, 'getOrInsertComputed', {
      configurable: true,
      writable: true,
      value: function getOrInsertComputed(this: Map<unknown, unknown>, key: unknown, callback: (key: unknown) => unknown): unknown {
        if (this.has(key)) {
          return this.get(key);
        }

        const value = callback(key);
        this.set(key, value);
        return value;
      }
    });
  }
}

export {};
