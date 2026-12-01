import type { DITokenOptions } from '../../types/di-token-options.type';

/**
 * A token injecting a value that is not the instance of a class of its own: a configuration, a signal, an instance of
 * an interface. Its description names it in the errors. With a `factory`, the root creates the value when no provider
 * gives the token, once per document.
 *
 * A multiple token (`Multi` and `multi: true`) has an array type: each of its providers gives one element, and the
 * injection gives the array of the elements the closest node providing the token gives, in the order of its providers.
 *
 * @template Value - The type of the value, an array for a multiple token.
 * @template Multi - Whether the token is multiple, `true` with `multi: true` in the options.
 *
 * @example
 * ```ts
 * export const API_URL = new DIToken<string>('API_URL');
 * export const THEME = new DIToken('THEME', { factory: () => new Signal.State<Theme>('light') });
 * export const VALIDATORS = new DIToken<readonly Validator[], true>('VALIDATORS', { multi: true });
 * ```
 */
export class DIToken<Value, Multi extends boolean = false> {
  /**
   * The name of the token, in the errors.
   */
  public readonly description: string;
  /**
   * Creates the value at the root when no provider gives the token, `undefined` when it must be provided.
   */
  public readonly factory: ((document: Node) => Value) | undefined;
  /**
   * Whether each provider of the token gives one element of the array the token injects.
   */
  public readonly multi: Multi;

  /**
   * Creates a token.
   *
   * @param description - The name of the token, in the errors.
   * @param options - Whether the token is multiple, required as `multi: true` for one, and the factory creating the
   *   value at the root when no provider gives the token.
   */
  constructor(description: string, ...options: Multi extends true ? [options: DITokenOptions<Value, true>] : [options?: DITokenOptions<Value, false>]);
  constructor(description: string, options?: DITokenOptions<Value, boolean>) {
    this.description = description;
    this.factory = options?.factory;
    this.multi = !!options?.multi as Multi;
  }

  /**
   * Names the token, as the errors do.
   *
   * @returns `DIToken(<description>)`.
   */
  public toString(): string {
    return `DIToken(${this.description})`;
  }
}
