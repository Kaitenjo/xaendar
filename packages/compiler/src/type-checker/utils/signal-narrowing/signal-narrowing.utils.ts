import type { Expression, Node } from 'typescript';
import { resolveExpression, ROOT_NODE, writeSignalRead } from '../../../generator/utils/generator/generator.utils';
import { collectGuardedPaths, getSignalPath, toSignalConstant } from '../../../generator/utils/signal-path/signal-path.utils';
import { forEachExpressionChild } from '../../../utils/expression-children/expression-children.utils';
import type { TypeCheckContext } from '../../models/context/context';
import type { Line } from '../../types/line.type';
import { plain } from '../line-builder/line-builder.utils';

/**
 * Registers, in the scope of an `@if` chain or of a `@switch`, a constant for each signal its conditions call without
 * arguments (see `addNarrowedSignal`), a signal of the component or the one of an object (`users.user()`): the
 * conditions and the branches read each signal through its constant, which TypeScript narrows, e.g. leaving out `null`
 * and `undefined` in the branch of `@if (user())`, while calling the signal again would read its whole type. A signal
 * read without being called, e.g. passed to a function, stays the signal. The call is kept before the access it starts,
 * for the features of the editor.
 *
 * Any member can hold a signal, its type being known only to TypeScript. Only a signal of the component always has its
 * constant in an `@if`. The others have one:
 *
 * - if they are read again, in the conditions or in the branches;
 * - unless the conditions call a method of them (`posts` in `posts.hasValue()`, see `collectGuardedPaths`).
 *
 * A signal an enclosing chain already narrows keeps its constant, so that the narrowings add up.
 *
 * The caller writes the branches first, which count the reads, then the constants ({@link declareNarrowedSignals}), then
 * the conditions.
 *
 * @example
 * // @if (user()) { { user().name } }
 * const __if12_user = root.user();
 * if ((root.user(), __if12_user)) {
 *   (root.user(), __if12_user.name);
 * }
 *
 * @param conditions - The conditions of the chain, or the expression of the `@switch`, in order.
 * @param prefix - The prefix of the names of the constants, telling the chain apart from the other ones.
 * @param context - The scope enclosing the chain, which the constants are declared in.
 * @param chainContext - The scope of the chain, enclosing its conditions and its branches.
 * @param isSwitch - Whether the chain is a `@switch`, where no signal always has its constant.
 */
export function narrowSignals(conditions: readonly Expression[], prefix: string, context: TypeCheckContext, chainContext: TypeCheckContext, isSwitch = false): void {
  const guarded = new Set<string>();
  for (let i = 0; i < conditions.length; i++) {
    collectGuardedPaths(conditions[i], guarded);
  }

  for (let i = 0; i < conditions.length; i++) {
    narrowReads(conditions[i], prefix, context, chainContext, guarded, isSwitch);
  }
}

/**
 * Writes the lines declaring the constants of a chain (see {@link narrowSignals}), once its branches are written: the
 * signals read once are read as they are from then on.
 *
 * @param chainContext - The scope of the chain.
 * @returns The lines, to write before the chain.
 */
export function declareNarrowedSignals(chainContext: TypeCheckContext): Line[] {
  return chainContext.takeNarrowedSignals().flatMap(({ lines }) => lines);
}

/**
 * Registers a constant for each signal a node, or a node it holds, reads that the chain does not narrow yet (see
 * {@link narrowSignals}).
 *
 * @param node - The node.
 * @param prefix - The prefix of the names of the constants.
 * @param context - The scope enclosing the chain.
 * @param chainContext - The scope of the chain.
 * @param guarded - The paths the conditions call a method of.
 * @param isSwitch - Whether the chain is a `@switch`.
 */
function narrowReads(node: Node, prefix: string, context: TypeCheckContext, chainContext: TypeCheckContext, guarded: ReadonlySet<string>, isSwitch: boolean): void {
  const path = getSignalPath(node);
  // A signal narrowed already is counted as read
  if (path && !chainContext.getNarrowedSignal(path.text)) {
    const { head, text } = path;
    const { expression, reactive } = resolveExpression(head, context, { resolver: ROOT_NODE });
    const always = !isSwitch && reactive && text === head.text;
    // Left as written, and declared by no scope: a global (`Date.now()`)
    const isGlobal = expression === head.text && !context.hasIdentifier(head.text) && !context.hasUnresolvableIdentifier(head.text) && !context.getImportedIdentifier(head.text);
    if (always || (!isGlobal && !guarded.has(text))) {
      const value = toSignalConstant(prefix, text);
      // Not mapped onto the template: the condition reports the errors of the call, which it keeps
      const lines = [plain(`const ${value} = ${writeSignalRead(path, context)};`)];
      chainContext.addNarrowedSignal(text, always ? { value, reads: 1, lines } : { value, reads: 1, optional: true, lines: [plain('// @ts-ignore'), ...lines] });
    }
  }

  forEachExpressionChild(node, child => narrowReads(child, prefix, context, chainContext, guarded, isSwitch));
}
