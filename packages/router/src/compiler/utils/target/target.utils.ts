import type { ExtensionDirectiveArgument, Span } from '@xaendar/compiler/extension';
import { getTemplateSpan } from '@xaendar/compiler/extension/define';
import { DOT_SEGMENT } from '../../../utils/match/match.utils';
import { COMPUTED_PART } from '../../constants/computed-part.constant';
import { TARGET_ARGUMENT } from '../../constants/target-argument.constant';
import type { Target } from '../../types/target.type';
import type { Expression, Node, Typescript } from '../../types/typescript.type';

/**
 * A part of a target: a text and its offset in the template, `-1` when its characters are not the ones of the template, or the
 * code computing it.
 */
type TargetPart = { readonly text: string, readonly start: number } | { readonly code: string };

/**
 * Reads the targets of the argument of a directive: its static value, or the strings its expression is or chooses between
 * (`admin() ? '/admin' : '/'`), a template literal and a concatenation beginning with a string included.
 *
 * @param argument - The argument.
 * @param source - The text of the template.
 * @param typescript - TypeScript.
 * @returns The targets, in the order they are written: none for another argument, or for a value the code computes whole.
 */
export function readTargets({ name, text, expression, valueSpan }: ExtensionDirectiveArgument, source: string, typescript: Typescript): Target[] {
  if (name !== TARGET_ARGUMENT || !valueSpan) {
    return [];
  }

  if (!expression) {
    const { start, end } = valueSpan;
    return [createTarget([{ text: text!, start: end - start === text!.length ? start : -1 }], valueSpan)];
  }

  const targets = new Array<Target>();
  const visit = (node: Expression): void => {
    const value = unwrap(node, typescript);
    if (typescript.isConditionalExpression(value)) {
      visit(value.whenTrue);
      visit(value.whenFalse);
      return;
    }

    if (typescript.isBinaryExpression(value) && CHOICES.some(choice => typescript.SyntaxKind[choice] === value.operatorToken.kind)) {
      visit(value.left);
      visit(value.right);
      return;
    }

    // ! are safe assertions, here and below: the template holds the expression of an argument
    const parts = readParts(value, source, typescript);
    if (parts) {
      targets.push(createTarget(parts, getTemplateSpan(value)!));
    }
  };

  visit(expression);
  return targets;
}

/**
 * The operators whose value is one of their operands.
 */
const CHOICES = ['QuestionQuestionToken', 'BarBarToken', 'AmpersandAmpersandToken'] as const;

/**
 * Takes the parentheses and the casts off an expression.
 *
 * @param node - The expression.
 * @param typescript - TypeScript.
 * @returns The expression they hold.
 */
export function unwrap(node: Expression, typescript: Typescript): Expression {
  while (typescript.isParenthesizedExpression(node) || typescript.isAsExpression(node) || typescript.isSatisfiesExpression(node) || typescript.isNonNullExpression(node)) {
    node = node.expression;
  }

  return node;
}

/**
 * Reads the parts of a string: a literal, a template literal, or a concatenation whose first operand is one.
 *
 * @param node - The expression.
 * @param source - The text of the template.
 * @param typescript - TypeScript.
 * @returns The parts, `undefined` for any other expression.
 */
function readParts(node: Expression, source: string, typescript: Typescript): TargetPart[] | undefined {
  if (typescript.isStringLiteralLike(node)) {
    return [readText(node, node.text, 1, 1)];
  }

  const codeOf = (part: Node): TargetPart => {
    const { start, end } = getTemplateSpan(part)!;
    return { code: source.slice(start, end) };
  };

  if (typescript.isTemplateExpression(node)) {
    // The text of a part of a template literal lies between its delimiters: a backtick or `}`, then `${` or a backtick
    return [
      readText(node.head, node.head.text, 1, 2),
      ...node.templateSpans.flatMap(({ expression, literal }) => [codeOf(expression), readText(literal, literal.text, 1, typescript.isTemplateTail(literal) ? 1 : 2)])
    ];
  }

  if (typescript.isBinaryExpression(node) && node.operatorToken.kind === typescript.SyntaxKind.PlusToken) {
    const left = readParts(unwrap(node.left, typescript), source, typescript);
    const right = unwrap(node.right, typescript);
    return left && [...left, ...typescript.isStringLiteralLike(right) ? [readText(right, right.text, 1, 1)] : [codeOf(right)]];
  }

  return undefined;
}

/**
 * Places the text of a literal in the template.
 *
 * @param node - The literal.
 * @param text - Its text.
 * @param opening - The length of the delimiter before it.
 * @param closing - The length of the delimiter after it.
 * @returns The part: placed nowhere when the literal writes its text with escapes.
 */
function readText(node: Node, text: string, opening: number, closing: number): TargetPart {
  const { start, end } = getTemplateSpan(node)!;
  return { text, start: end - start - opening - closing === text.length ? start + opening : -1 };
}

/**
 * Joins the parts of a target.
 *
 * @param parts - The parts.
 * @param span - The span of the target in the template.
 * @returns The target.
 */
function createTarget(parts: readonly TargetPart[], span: Span): Target {
  const offsets = new Array<number>();
  const computed = new Array<string>();
  let text = '';
  for (const part of parts) {
    if ('code' in part) {
      text += COMPUTED_PART;
      computed.push(part.code);
      offsets.push(-1);
    } else {
      text += part.text;
      for (let i = 0; i < part.text.length; i++) {
        offsets.push(part.start === -1 ? -1 : part.start + i);
      }
    }
  }

  return { span, text, offsets, computed };
}

/**
 * Tells whether a target is resolved against the page shown, as the types of the router read it: the empty one, a query, a
 * fragment, a dot segment.
 *
 * @param text - The text of the target.
 * @returns `true` when the target names no path from the root of the application.
 */
export function isRelativeTarget(text: string): boolean {
  return text === '' || text.startsWith('?') || text.startsWith('#') || DOT_SEGMENT.test(text);
}

/**
 * Writes a part of the text of a target as the code does, the computed parts between `${` and `}`.
 *
 * @param target - The target.
 * @param start - The index of the first character of the part.
 * @param end - The index of the character after its last one.
 * @returns The part.
 */
export function writeTarget({ text, computed }: Target, start: number, end: number): string {
  // The computed parts before this one
  let index = text.slice(0, start).split(COMPUTED_PART).length - 1;
  return text.slice(start, end).replaceAll(COMPUTED_PART, () => `\${${computed[index++]}}`);
}
