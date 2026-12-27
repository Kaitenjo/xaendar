import { type Diagnostic, forEachChild, isIdentifier, isParenthesizedExpression, isPropertyAccessExpression, type Node } from 'typescript';
import { toTemplateMessage } from '../mapping-resolver/mapping-resolver.utils';

/**
 * The code of the hint TypeScript gives with a type error when the value has the expected type once called: "Did you mean
 * to call this expression?".
 */
const CALL_HINT = 6212;

/**
 * Describes the type error TypeScript reports on the type-check code of a template for a signal, or a function, given
 * without its call where its value would fit: an input (`count="{ num }"`), a style property, the list of a `@for`, an
 * argument of a call. The error alone names the types of the signals, not what to write.
 *
 * Shared by the editor and the build, so that both tell the same.
 *
 * @example
 * // <my-child count="{ num }" />
 * describeUncalledSignal(diagnostic); // "'num' is a signal or a function, not the value expected here: call it to …"
 *
 * @param diagnostic - The error.
 * @returns The message, `undefined` when calling the value would not solve the error.
 */
export function describeUncalledSignal({ relatedInformation }: Pick<Diagnostic, 'relatedInformation'>): string | undefined {
  const hint = relatedInformation?.find(({ code }) => code === CALL_HINT);
  if (!hint?.file) {
    return undefined;
  }

  const { file, start = 0, length = 0 } = hint;
  return describeUncalledValue(findNode(file, start, start + length)!, 'not the value expected here');
}

/**
 * Writes the message about a signal, or a function, a template reads without calling it, naming it as the template does.
 *
 * @param expression - The expression of the type-check code, between parentheses or not.
 * @param reason - What is wrong with the value left uncalled there.
 * @returns The message.
 */
export function describeUncalledValue(expression: Node, reason: 'always true' | 'not the value expected here' | 'not the value to write'): string {
  let value = expression;
  while (isParenthesizedExpression(value)) {
    value = value.expression;
  }

  const name = isIdentifier(value) || isPropertyAccessExpression(value) ? toTemplateMessage(value.getText()) : undefined;
  return `${name ? `'${name}'` : 'This expression'} is a signal or a function, ${reason}: call it to read its value${name ? `, ${name}()` : ''}.`;
}

/**
 * Finds the outermost node covering exactly a range of a file.
 *
 * @param node - The node to look into.
 * @param start - The start of the range.
 * @param end - The end of the range.
 * @returns The node, `undefined` when none covers it.
 */
function findNode(node: Node, start: number, end: number): Node | undefined {
  if (start < node.pos || end > node.end) {
    return undefined;
  }

  return node.getStart() === start && node.end === end ? node : forEachChild(node, child => findNode(child, start, end));
}
