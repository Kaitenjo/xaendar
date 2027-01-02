import { ASTNodeType, isNotBlank, validateExpression, type ElementNode, type InterpolationNode } from '@xaendar/compiler/extension';
import type { TemplateExpression } from 'typescript';
import type { MessageNode } from '../../types/message-node.type';
import { toTemplate } from '../code-translation/code-translation.utils';

/**
 * Reads the message of an attribute bound to a template literal with values, `title="{ `Remove ${ name() }` }"`.
 *
 * @param node - The value of the attribute.
 * @returns The texts of the template literal, their escapes read, and the value between each two of them, as an interpolation
 *   of the template; `undefined` for any other expression, and for a template literal with no words or no value.
 */
export function readTemplateLiteral({ expression, span }: InterpolationNode): { readonly texts: readonly string[], readonly values: readonly InterpolationNode[] } | undefined {
  // The package imports no TypeScript: a template literal with values is the only expression holding spans
  if (!('templateSpans' in expression)) {
    return undefined;
  }

  const { head, templateSpans } = expression as TemplateExpression;
  const texts = [head.text, ...templateSpans.map(({ literal }) => literal.text)];
  return texts.some(isNotBlank) ? { texts, values: templateSpans.map(({ expression: value }) => ({ type: ASTNodeType.Interpolation, expression: value, span })) } : undefined;
}

/**
 * Writes the value of such an attribute from its message: the template literal the template would hold, had it been written
 * in the language of the message, `null` and `undefined` as an empty text (see `toTemplate`).
 *
 * @param parts - The parts of the message, texts and placeholders.
 * @param nodes - The node of each placeholder (see `MessageSite.nodes`).
 * @param node - The value the template writes.
 * @returns The value to put in its place.
 */
export function writeTemplateLiteral(parts: readonly MessageNode[], nodes: ReadonlyMap<string, InterpolationNode | ElementNode>, node: InterpolationNode): InterpolationNode {
  const code = toTemplate(parts, name => `(${(nodes.get(name) as InterpolationNode).expression.getText()})`);
  return { ...node, expression: validateExpression(code).node };
}
