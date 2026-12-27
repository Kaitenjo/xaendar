import type { ResolvedClass } from './resolved-class.type';
import type { ScopedExpression } from './scoped-expression.type';

/**
 * What the names of a function hold in one of its calls, as the compiler follows a mixin (`Counting(CustomElement)`): its
 * parameters the arguments, and the classes and the variables its body declares, along with the names of the functions
 * enclosing it. A name whose value is not read (`let mixed;`, `{ base }` among the parameters) holds `undefined`.
 */
export type FunctionScope = ReadonlyMap<string, ScopedExpression | ResolvedClass | undefined>;
