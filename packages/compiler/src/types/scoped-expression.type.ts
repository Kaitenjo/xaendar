import type { Expression, SourceFile } from 'typescript';
import type { FunctionScope } from './function-scope.type';

/**
 * An expression naming or creating a class, together with what its names refer to: the file holding it and, for one
 * in the body of a function, the scope of the call evaluating it.
 */
export type ScopedExpression = {
  /**
   * The file holding the expression.
   */
  readonly sourceFile: SourceFile;
  /**
   * The expression.
   */
  readonly expression: Expression;
  /**
   * The names of the call evaluating the expression, `undefined` outside a function.
   */
  readonly scope?: FunctionScope | undefined;
}
