import type { InitializerProvider } from './initializer-provider.type';
import type { Provider } from './provider.type';
import type { RefusedProvider } from './refused-provider.type';

/**
 * A list of providers, each one checked against its own token: `Values` holds the type of the value of each one,
 * inferred from its token, so that a value, a class, a factory or an existing token of another type is an error. The
 * initializers (see `provideInitializer`) go among them, in the order they run.
 *
 * @template Values - The types of the values, in the order of the providers.
 * @template Place - What the list is given to, whose initializers it accepts: `'class'` for `@Provide`, the default,
 *   `'root'` for `provideRoot`.
 */
export type ProvidersOf<Values extends readonly unknown[], Place extends 'class' | 'root' = 'class'> = { readonly [Index in keyof Values]: Provider<Values[Index]> | InitializerProvider<Place> | RefusedProvider<Values[Index]> };
