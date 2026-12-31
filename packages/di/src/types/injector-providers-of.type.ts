import type { Provider } from './provider.type';
import type { RefusedProvider } from './refused-provider.type';

/**
 * The providers of an injector out of the DOM (see `createInjector`), each one checked against its own token as
 * `ProvidersOf` does, without initializers: an injector out of the DOM is never connected, so it never starts them.
 *
 * @template Values - The types of the values, in the order of the providers.
 */
export type InjectorProvidersOf<Values extends readonly unknown[]> = { readonly [Index in keyof Values]: Provider<Values[Index]> | RefusedProvider<Values[Index]> };
