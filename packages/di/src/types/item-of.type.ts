/**
 * The type of the elements of an array type, `never` for any other type: what each provider of a multiple token gives.
 * `unknown` for `unknown`, so that a `Provider` of any token accepts the providers of the multiple ones too.
 *
 * @template Value - The array type.
 */
export type ItemOf<Value> = unknown extends Value ? unknown : Value extends readonly (infer Item)[] ? Item : never;
