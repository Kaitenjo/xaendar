/**
 * The bases of an application by the key of its variant, each written as the path of an URL is, with a slash at both
 * ends: the longest first, so that the first one holding a path is the closest (`/en/gb/` before `/en/` before `/`).
 */
export type Bases = ReadonlyMap<string, string>;

/**
 * Writes the bases of an application as the router compares them.
 *
 * @param bases - The base of each variant, by its key, its slashes at the ends optional.
 * @returns The bases, the longest first.
 * @throws {TypeError} Without any, and when two variants have the same.
 */
export function normalizeBases(bases: Readonly<Record<string, string>>): Bases {
  const keys = new Map<string, string>();
  for (const [key, base] of Object.entries(bases)) {
    // written by an URL, encoded as the path of the pages is
    const url = new URL('http://x');
    url.pathname = `/${base.split('/').filter(Boolean).join('/')}/`.replace('//', '/');
    const other = keys.get(url.pathname);
    if (other !== undefined) {
      throw new TypeError(`@xaendar/router: withBases() is given the base ${url.pathname} twice, for ${JSON.stringify(other)} and ${JSON.stringify(key)}: the URL tells the variant by its base`);
    }

    keys.set(url.pathname, key);
  }

  if (!keys.size) {
    throw new TypeError('@xaendar/router: withBases() needs the base of one variant of the application at least');
  }

  return new Map(Array.from(keys, ([base, key]) => [key, base] as const).sort(([, first], [, second]) => second.length - first.length));
}

/**
 * Finds the base holding the path of an URL: the longest one, whatever the others it starts with.
 *
 * @param bases - The bases.
 * @param pathname - The path of the URL.
 * @returns The key of the variant and its base, `undefined` when none holds it.
 */
export function findBase(bases: Bases, pathname: string): readonly [key: string, base: string] | undefined {
  for (const entry of bases) {
    // the base without its last slash, `/it` for `/it/`, is the base
    if (pathname.startsWith(entry[1]) || `${pathname}/` === entry[1]) {
      return entry;
    }
  }

  return undefined;
}
