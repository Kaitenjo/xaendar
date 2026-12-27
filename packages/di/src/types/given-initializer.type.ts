import type { InitializerProvider } from './initializer-provider.type';

/**
 * An initializer as the injector keeps it in a list, what it can be given to erased.
 */
export type GivenInitializer = Pick<InitializerProvider, 'initializer'>;
