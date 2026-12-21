import { ServerAttributeModel } from '../server-attribute-model/server-attribute-model';

/**
 * The ASCII whitespace separating the tokens of an attribute.
 */
const ASCII_WHITESPACE = /[\t\n\f\r ]+/;

/**
 * The tokens of an attribute of an element of the server DOM, such as the classes of its `classList`: the members of
 * `DOMTokenList` the runtime uses, which write the attribute as a browser writes it, an ordered set of tokens separated
 * by a space. The tokens are read once, and written once the attribute is read (see `ServerAttributeModel`).
 */
export class ServerTokenList extends ServerAttributeModel<Set<string>> {
  /**
   * The number of tokens.
   *
   * @returns The number of distinct tokens of the attribute.
   */
  public get length(): number {
    return this._read().size;
  }

  /**
   * The value of the attribute, as it is written.
   *
   * @returns The value, an empty string when the element does not have the attribute.
   */
  public get value(): string {
    this._flush();
    return this._owner.getAttribute(this._attribute) ?? '';
  }

  /**
   * Tells whether the attribute holds a token.
   *
   * @param token - The token.
   * @returns `true` when the attribute holds it.
   */
  public contains(token: string): boolean {
    return this._read().has(token);
  }

  /**
   * Adds tokens the attribute does not hold, at its end.
   *
   * @param tokens - The tokens.
   * @throws A `SyntaxError` for an empty token, an `InvalidCharacterError` for a token holding whitespace.
   */
  public add(...tokens: string[]): void {
    validate(tokens);
    // The update steps of DOMTokenList write no attribute the element does not have for no token
    if (tokens.length || this._isPresent()) {
      const set = this._change();
      for (let i = 0; i < tokens.length; i++) {
        set.add(tokens[i]);
      }
    }
  }

  /**
   * Removes tokens from the attribute.
   *
   * @param tokens - The tokens.
   * @throws A `SyntaxError` for an empty token, an `InvalidCharacterError` for a token holding whitespace.
   */
  public remove(...tokens: string[]): void {
    validate(tokens);
    if (this._isPresent()) {
      const set = this._change();
      for (let i = 0; i < tokens.length; i++) {
        set.delete(tokens[i]);
      }
    }
  }

  /**
   * Removes a token the attribute holds, or adds one it does not hold, as `DOMTokenList.toggle` does: `force` only adds
   * it, or only removes it, and the attribute is not written when nothing changes.
   *
   * @param token - The token.
   * @param force - `true` to only add the token, `false` to only remove it.
   * @returns Whether the attribute holds the token afterwards.
   * @throws A `SyntaxError` for an empty token, an `InvalidCharacterError` for a token holding whitespace.
   */
  public toggle(token: string, force?: boolean): boolean {
    validate([token]);
    if (this._read().has(token)) {
      if (!force) {
        this._change().delete(token);
      }

      return !!force;
    }

    if (force !== false) {
      this._change().add(token);
    }

    return force !== false;
  }

  /**
   * Returns the value of the attribute.
   *
   * @returns The value, as `value` returns it.
   */
  public toString(): string {
    return this.value;
  }

  /**
   * Reads the distinct tokens of the text of the attribute, in order.
   *
   * @param text - The text.
   * @returns The tokens.
   */
  protected _parse(text: string): Set<string> {
    const tokens = text.split(ASCII_WHITESPACE);
    const set = new Set<string>();
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i]) {
        set.add(tokens[i]);
      }
    }

    return set;
  }

  /**
   * Writes the tokens as the text of the attribute, separated by a space, as the update steps of `DOMTokenList` do.
   *
   * @param tokens - The tokens.
   * @returns The text.
   */
  protected _serialize(tokens: Set<string>): string {
    return Array.from(tokens).join(' ');
  }
}

/**
 * Validates tokens as `DOMTokenList` does.
 *
 * @param tokens - The tokens.
 * @throws A `SyntaxError` for an empty token, an `InvalidCharacterError` for a token holding whitespace.
 */
function validate(tokens: string[]): void {
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token) {
      throw new DOMException('The token must not be empty', 'SyntaxError');
    }

    if (ASCII_WHITESPACE.test(token)) {
      throw new DOMException(`The token "${token}" contains whitespace`, 'InvalidCharacterError');
    }
  }
}
