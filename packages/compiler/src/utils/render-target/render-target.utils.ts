import { isIdentifier } from 'typescript';
import type { CompilerContext } from '../../models/compiler-context/compiler-context.model';
import type { RenderNode } from '../../parser/types/nodes/render-node.type';
import type { ElementNamespace } from '../../types/element-namespace.type';

/**
 * The names of the namespaces, as the error messages write them.
 */
const NAMESPACE_NAMES: Readonly<Record<ElementNamespace, string>> = { html: 'HTML', svg: 'SVG', mathml: 'MathML' };

/**
 * Tells whether a `@render` calls a template declared in its scope or in an enclosing one by name, whose content is
 * rendered once, in place of the `@render`: any other one calls an expression (see {@link getRenderedTemplate}), and
 * is a block, whose content changes with the template it gives.
 *
 * @param node - The `@render`.
 * @param context - The context of the scope of the `@render`.
 * @returns `true` when it calls a template by name.
 */
export function rendersTemplateByName(node: Pick<RenderNode, 'callee' | 'calleeExpression'>, context: Pick<CompilerContext, 'getTemplateNamespace'>): boolean {
  return isIdentifier(node.calleeExpression) && !!context.getTemplateNamespace(node.callee);
}

/**
 * Tells which template a `@render` renders by name: the name it calls, when it refers to a template declared in its
 * scope or in an enclosing one, whose content must be created in the namespace the `@render` creates its elements in.
 * Any other `@render` calls an expression whose value is a template (`@render rowTemplate()(item)`, or the name of a
 * variable or of a member holding one), rendered whatever it is.
 *
 * @param node - The `@render`.
 * @param context - The context of the scope of the `@render`, which tells the namespace the content of the template a
 *   name refers to is created in (`undefined` if the name doesn't refer to a template), and whether several templates
 *   are declared with the name.
 * @param namespace - The namespace the `@render` creates its elements in.
 * @returns The name of the template, `undefined` when the `@render` calls an expression.
 * @throws If the template creates its content in another namespace, or several templates are declared with its name.
 */
export function getRenderedTemplate(node: Pick<RenderNode, 'callee' | 'calleeSpan' | 'calleeExpression'>, context: Pick<CompilerContext, 'getTemplateNamespace' | 'assertSingleTemplate'>, namespace: ElementNamespace): string | undefined {
  if (!rendersTemplateByName(node, context)) {
    return undefined;
  }

  const { callee, calleeSpan } = node;
  context.assertSingleTemplate(callee, calleeSpan);

  const templateNamespace = context.getTemplateNamespace(callee)!;
  if (templateNamespace !== namespace) {
    throw new Error(`Template "${callee}" is declared among ${NAMESPACE_NAMES[templateNamespace]} elements, and its content cannot be rendered among ${NAMESPACE_NAMES[namespace]} elements: declare it in the namespace it is rendered in`, { cause: calleeSpan });
  }

  return callee;
}
