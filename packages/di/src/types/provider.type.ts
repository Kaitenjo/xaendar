import type { ClassProvider } from './class-provider.type';
import type { ExistingProvider } from './existing-provider.type';
import type { FactoryProvider } from './factory-provider.type';
import type { ValueProvider } from './value-provider.type';

/**
 * What gives the value of a token: a class, which is its own token and is instantiated without arguments, or an object
 * naming the token and how the value is had.
 *
 * @template Value - The type of the value.
 */
export type Provider<Value = unknown> = (new () => Value) | ValueProvider<Value> | ClassProvider<Value> | FactoryProvider<Value> | ExistingProvider<Value>;
