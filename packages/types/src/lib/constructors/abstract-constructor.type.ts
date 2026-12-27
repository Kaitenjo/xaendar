import type { NotInferred } from './not-inferred.type';

/**
 * An abstract constructor function type that can accept any number of arguments
 * and return an instance of the specified type, inferred from the constructor alone (see `Constructor`).
 *
 * @template T - The type of the instances.
 * @template Statics - The static members the class must have: an object type, an interface or the `typeof` of a class, read
 * without its constructor, since a subclass may have another one and the one of an abstract class cannot be called.
 */
export type AbstractConstructor<
  T extends object = object,
  Statics extends object = object
> = (abstract new (...args: any[]) => T) & { [Key in keyof Statics]: Statics[Key] } & {
  prototype: NotInferred<T>
};