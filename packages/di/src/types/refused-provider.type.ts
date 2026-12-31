import type { ItemOf } from './item-of.type';
import type { Token } from './token.type';

/**
 * The key of what no object holds (see {@link RefusedProvider}).
 */
declare const ONE_WAY_ONLY: unique symbol;

/**
 * What the errors of TypeScript compare an object that is no provider with: every way to have the value, with the type
 * the token asks for. No object is one, nothing giving {@link ONE_WAY_ONLY}.
 *
 * N.B. Deliberate: TypeScript explains an object no member of a union takes by the last of the members sharing the most
 * names with it. Without this one, last in the lists of providers, that is a provider forbidding the field given: a
 * value of the wrong type would be "not assignable to type 'undefined'". `value` and, for a token of an array, `multi`
 * are the ones named as missing.
 *
 * @template Value - The type of the value of the token, inferred from the token only.
 */
export type RefusedProvider<Value> = (Value extends readonly unknown[] ? { readonly multi: boolean } : unknown) & {
  readonly token: Token<Value>;
  readonly multi?: boolean;
  readonly value: NoInfer<Value | ItemOf<Value>>;
  readonly class?: new () => NoInfer<Value | ItemOf<Value>>;
  readonly factory?: (owner: Node) => NoInfer<Value | ItemOf<Value>>;
  readonly existing?: Token<NoInfer<Value | ItemOf<Value>>>;
  readonly [ONE_WAY_ONLY]: never;
};
