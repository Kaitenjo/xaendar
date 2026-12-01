import type { Provider } from './provider.type';

/**
 * A list of providers, each one checked against its own token: `Values` holds the type of the value of each one,
 * inferred from its token, so that a value, a class, a factory or an existing token of another type is an error.
 *
 * @template Values - The types of the values, in the order of the providers.
 */
export type ProvidersOf<Values extends readonly unknown[]> = { readonly [Index in keyof Values]: Provider<Values[Index]> };
