/**
 * Gives the name of the class of an object, read from its prototype.
 *
 * @param value - The object.
 * @returns The name, `undefined` for an object with no class, or whose class gives no text as its name.
 * @throws When the object is a proxy refusing to be read.
 */
export function classNameOf(value: object): string | undefined {
  const prototype = Object.getPrototypeOf(value) as { readonly constructor?: { readonly name?: unknown } } | null;
  const name = prototype?.constructor?.name;
  return typeof name === 'string' ? name : undefined;
}
