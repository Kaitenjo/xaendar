/**
 * The key of the static member holding, during development, the path of the file declaring a component or a directive:
 * the plugin of `@xaendar/build-tools` writes it, so that the class a module evaluated again declares replaces the one
 * registered before (see {@link isSameSource}), while two classes of different files never replace each other, even
 * when they are named alike, as the ones of two versions of a library are.
 */
export const DEV_SOURCE = Symbol.for('xaendar.source');

/**
 * Matches the name of a scope (see `createScope`): a letter, then letters, digits, `-` and `_`. It never holds `:`,
 * which separates it from the tag or the selector in the templates (`<legacy:acme-button>`).
 */
const SCOPE_NAME_RE = /^[A-Za-z][\w-]*$/;

/**
 * Tells whether two classes are the same component or directive, declared by the same file evaluated again by the
 * development server, which creates a new class with the same selector: only a class whose file the plugin of
 * `@xaendar/build-tools` wrote (see {@link DEV_SOURCE}) is.
 *
 * @param registered - The class registered with the selector.
 * @param klass - The class being registered.
 * @returns `true` when both declare the same file.
 */
export function isSameSource(registered: object, klass: object): boolean {
  const source = (klass as Partial<Record<typeof DEV_SOURCE, string>>)[DEV_SOURCE];
  return source !== undefined && source === (registered as Partial<Record<typeof DEV_SOURCE, string>>)[DEV_SOURCE];
}

/**
 * Describes the name of a scope the templates could not write before a tag or a selector (see {@link SCOPE_NAME_RE}).
 *
 * @param name - The name.
 * @returns The reason the name is invalid, `undefined` for a valid one.
 */
export function describeInvalidScopeName(name: string): string | undefined {
  return SCOPE_NAME_RE.test(name) ? undefined : `Scope name "${name}" is invalid: it starts with a letter and holds only letters, digits, '-' and '_', the templates writing it before the tag or the selector (<${name}:acme-button>)`;
}
