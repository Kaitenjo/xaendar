import { forEachChild, isAsExpression, isIdentifier, type Node } from 'typescript';
import { getRuntimeExpression } from '../runtime-expression/runtime-expression.utils';

/**
 * Visits the children of a node of a template expression as `forEachChild` does, leaving out the type of a cast
 * (`Date` in `format(value as Date)`): it is TypeScript only, and reads nothing. A name an extension writes in the place
 * of an expression of the template (see `createRuntimeCall`) holds that expression.
 *
 * @param node - The node.
 * @param callback - Invoked for each child, until it returns a truthy value.
 * @returns The first truthy value returned by the callback, `undefined` if there is none.
 */
export function forEachExpressionChild<TResult>(node: Node, callback: (child: Node) => TResult | undefined): TResult | undefined {
  if (isIdentifier(node)) {
    const held = getRuntimeExpression(node);
    return held && callback(held.expression);
  }

  return isAsExpression(node) ? callback(node.expression) : forEachChild(node, callback);
}
