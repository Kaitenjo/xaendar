import type { DITokenOptions } from '../../types/di-token-options.type';

/**
 * A token injecting a value that is not the instance of a class of its own: a configuration, a signal, an instance of
 * an interface. Its description names it in the errors. With a `factory`, the root creates the value when no provider
 * gives the token, once per document.
 *
 * @template Value - The type of the value.
 *
 * @example
 * ```ts
 * export const API_URL = new DIToken<string>('API_URL');
 * export const THEME = new DIToken('THEME', { factory: () => new Signal.State<Theme>('light') });
 * ```
 */
export class DIToken<Value> {
  /**
   * The name of the token, in the errors.
   */
  public readonly description: string;
  /**
   * Creates the value at the root when no provider gives the token, `undefined` when it must be provided.
   */
  public readonly factory: DITokenOptions<Value>['factory'];

  /**
   * Creates a token.
   *
   * @param description - The name of the token, in the errors.
   * @param options - The factory creating the value at the root when no provider gives the token.
   */
  constructor(description: string, options?: DITokenOptions<Value>) {
    this.description = description;
    this.factory = options?.factory;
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
