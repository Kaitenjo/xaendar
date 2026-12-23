import type { Identifier } from 'typescript';
import type { ExtensionRuntimeExpression } from '../../extension/types/extension-runtime-expression.type';

/**
 * The expressions of the template the arguments of the calls of `createRuntimeCall` hold, by the identifier written in the
 * place of each.
 *
 * N.B. Deliberate: the nodes of the template themselves, never their text parsed again, which would lose their place in the
 * template and what an extension marked in them.
 */
const RUNTIME_EXPRESSIONS = new WeakMap<Identifier, ExtensionRuntimeExpression>();

/**
 * Makes an identifier stand for an expression of the template: who reads or writes the expression holding it goes through
 * the expression instead (see {@link getRuntimeExpression}).
 *
 * @param identifier - The identifier.
 * @param expression - What it stands for.
 */
export function setRuntimeExpression(identifier: Identifier, expression: ExtensionRuntimeExpression): void {
  RUNTIME_EXPRESSIONS.set(identifier, expression);
}

/**
 * Gives the expression of the template an identifier stands for (see `createRuntimeCall`).
 *
 * @param identifier - An identifier of an expression.
 * @returns The expression, `undefined` for any other name.
 */
export function getRuntimeExpression(identifier: Identifier): ExtensionRuntimeExpression | undefined {
  return RUNTIME_EXPRESSIONS.get(identifier);
}
