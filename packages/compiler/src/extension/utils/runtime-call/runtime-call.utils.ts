import type { CallExpression, Identifier } from 'typescript';
import { ASTNodeType } from '../../../parser/types/node.enum';
import type { InterpolationNode } from '../../../parser/types/nodes/interpolation-node.type';
import { validateExpression } from '../../../parser/utils/expression-validator/expression-validator';
import type { Span } from '../../../types/span.type';
import { collectReads } from '../../../utils/expression-reads/expression-reads.utils';
import { setRuntimeExpression } from '../../../utils/runtime-expression/runtime-expression.utils';
import type { ExtensionRuntimeExpression } from '../../types/extension-runtime-expression.type';
import type { ExtensionRuntimeHelper } from '../../types/extension-runtime-helper.type';

/**
 * The functions the calls of {@link createRuntimeCall} call, by the identifier naming each.
 *
 * N.B. Deliberate: by the identifier itself, never by its name, so that a member of the component or a variable of the
 * template named alike stays what it is, in the arguments of the call too.
 */
const RUNTIME_HELPERS = new WeakMap<Identifier, ExtensionRuntimeHelper>();

/**
 * Writes an interpolation calling a function of a module, for the `transform` of an extension to put where a template has
 * a value: the value of an attribute, or an interpolation of the content. The code of both generators imports the function
 * and calls it by its name, whatever the component and the template name alike, and it is a binding as any call is: it runs
 * again when a signal the function reads changes. A component whose template holds one is interactive for the analysis of
 * the static components.
 *
 * On an attribute, the interpolation standing for its static text is marked with `replacesText`, and
 * with `checkedUrl` when the extension checked every URL it can give (see `InterpolationNode`).
 *
 * @example
 * // title="Welcome" becomes a binding calling _shout('Welcome') of @acme/fake/runtime
 * attribute.value = { ...createRuntimeCall({ module: '@acme/fake/runtime', name: '_shout' }, [toStringLiteral('Welcome')], attribute.span), replacesText: true };
 *
 * @example
 * // { user()!.name } becomes _shout({ name: () => this.user().name }), the expression keeping its place in the template
 * createRuntimeCall({ module: '@acme/fake/runtime', name: '_shout' }, ['{ name: __0 }'], node.span, { __0: { ...node, deferred: true } });
 *
 * @param helper - The function to call.
 * @param args - The code of its arguments, each an expression a template can hold (see `validateExpression`), resolved
 *   against the scope of the node: a literal, a member of the component, a variable of the template.
 * @param span - What the interpolation takes the place of in the template.
 * @param expressions - The expressions of the template the arguments hold, by the name they write in the place of each: a
 *   name starting with `__`, which none of the template declares.
 * @returns The interpolation.
 * @throws If the name of the function or an argument is not an expression of a template.
 */
export function createRuntimeCall(helper: ExtensionRuntimeHelper, args: readonly string[], span: Span, expressions?: Readonly<Record<string, ExtensionRuntimeExpression>>): InterpolationNode {
  const { node } = validateExpression(`${helper.name}(${args.join(', ')})`);
  RUNTIME_HELPERS.set((node as CallExpression).expression as Identifier, helper);
  if (expressions) {
    const reads = collectReads(node);
    for (let i = 0; i < reads.length; i++) {
      const { text } = reads[i];
      if (Object.hasOwn(expressions, text)) {
        setRuntimeExpression(reads[i], expressions[text]);
      }
    }
  }

  return { type: ASTNodeType.Interpolation, expression: node, span };
}

/**
 * Gives the function of a module an identifier of an expression names (see {@link createRuntimeCall}).
 *
 * @param identifier - An identifier of an expression.
 * @returns The function, `undefined` for any other name.
 */
export function getRuntimeHelper(identifier: Identifier): ExtensionRuntimeHelper | undefined {
  return RUNTIME_HELPERS.get(identifier);
}
