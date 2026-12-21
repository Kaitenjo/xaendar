import { getExpressionKey, getPlaceholderBase } from '../../utils/message-text/message-text.utils';

/**
 * The names a message gives the interpolations of its text (`{name}`): the one of an expression is made from its source
 * (`a.b.c` is `a_b_c`, any other expression `INTERPOLATION`), a number appended when the message gives it to another
 * expression (`INTERPOLATION_1`), and the same expression is one name wherever it is written. The messages of templates
 * and the ones of code name their placeholders alike, so that a catalog holds both.
 */
export class PlaceholderNames {
  /**
   * The names given, by the key of their expression.
   */
  private readonly _names = new Map<string, string>();
  /**
   * The names given.
   */
  private readonly _taken = new Set<string>();

  /**
   * Gives the name of the placeholder of an expression.
   *
   * @param source - The source of the expression.
   * @returns The name, and whether the expression is the first of the message to have it.
   */
  public nameOf(source: string): { readonly name: string; readonly added: boolean } {
    const key = getExpressionKey(source);
    let name = this._names.get(key);
    if (name !== undefined) {
      return { name, added: false };
    }

    const base = getPlaceholderBase(source);
    name = base;
    for (let n = 1; this._taken.has(name); n++) {
      name = `${base}_${n}`;
    }

    this._taken.add(name);
    this._names.set(key, name);
    return { name, added: true };
  }
}
