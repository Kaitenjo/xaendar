import type { ClassProvider } from './class-provider.type';
import type { ExistingProvider } from './existing-provider.type';
import type { FactoryProvider } from './factory-provider.type';
import type { ValueProvider } from './value-provider.type';

/**
 * Every member a provider given as an object may hold, which the injector reads to tell how the value is had.
 */
export type ProviderRecord = Partial<ValueProvider<unknown> & ClassProvider<unknown> & FactoryProvider<unknown> & ExistingProvider<unknown>>;
