/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NotInferred } from './not-inferred.type';

/**
 * A constructor function type that can accept any number of arguments and return an instance of any type.
 *
 * The type of the instances is inferred from the constructor alone: the `prototype` of a class known by its signature,
 * such as `new () => Card`, is `any`, which its instances would be too.
 *
 * @template T - The type of the instances.
 * @template Statics - The static members the class must have: an object type, an interface or the `typeof` of a class, read
 * without its constructor, since a subclass may have another one and the one of an abstract class cannot be called.
 */
export type Constructor<
  T extends object = object,
  Statics extends object = object
> = (new (...args: any[]) => T) & { [Key in keyof Statics]: Statics[Key] } & {
  prototype: NotInferred<T>
};