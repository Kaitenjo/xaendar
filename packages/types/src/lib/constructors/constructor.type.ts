/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NotInferred } from './not-inferred.type';

/**
 * A constructor function type that can accept any number of arguments and return an instance of any type.
 *
 * The type of the instances is inferred from the constructor alone: the `prototype` of a class known by its signature,
 * such as `new () => Card`, is `any`, which its instances would be too.
 */
export type Constructor<
  T extends object = object,
  Statics extends Record<string, unknown> | undefined = undefined
> = (new (...args: any[]) => T) & (Statics extends undefined ? object : Statics) & {
  prototype: NotInferred<T>
};