/**
 * A provider, as the devtools show it.
 */
export type InspectedProvider = {
  /**
   * The name of its token.
   */
  readonly token: string;
  /**
   * How it gives its value.
   */
  readonly kind: 'class' | 'value' | 'factory' | 'existing';
  /**
   * Whether it gives one element of the array of its token.
   */
  readonly multi: boolean;
  /**
   * Whether a level nearer to the node gives the token, or a later provider of the same level: an injection from the node
   * never reaches this one, but with `merge`.
   */
  readonly hidden: boolean;
  /**
   * Whether its value exists: it is created by the first injection. A provider of another token (`existing`) never
   * holds one.
   */
  readonly created: boolean;
  /**
   * The value, `undefined` when it does not exist yet.
   */
  readonly value: unknown;
};
