import type { ClassLikeDeclaration } from 'typescript';
import type { FunctionScope } from './function-scope.type';
import type { ResolvedDeclaration } from './resolved-declaration.type';

/**
 * A class together with the file declaring it, needed to resolve
 * the imports its heritage clause and member types refer to.
 */
export type ResolvedClass = ResolvedDeclaration<ClassLikeDeclaration> & {
  /**
   * The names of the call creating the class, for the one a mixin returns: the base class it extends is a parameter.
   */
  readonly scope?: FunctionScope | undefined;
};
