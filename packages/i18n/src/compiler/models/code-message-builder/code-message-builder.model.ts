import type { ExtensionTypescript } from '@xaendar/compiler/extension';
import type { Expression, SourceFile, StringLiteral, TemplateLiteral } from 'typescript';
import type { CodeExpression } from '../../types/code-expression.type';
import type { I18nPlaceholder } from '../../types/i18n-placeholder.type';
import { escapeMessageText } from '../../utils/message-text/message-text.utils';
import { PlaceholderNames } from '../placeholder-names/placeholder-names.model';

/**
 * Writes the text of a message of code from its literals, and lists its placeholders.
 */
export class CodeMessageBuilder {
  /**
   * The placeholders met so far, in the order the text writes them.
   */
  public readonly placeholders = new Array<I18nPlaceholder>();
  /**
   * The names given to the interpolations.
   */
  private readonly _names = new PlaceholderNames();

  /**
   * Creates the builder of a message.
   *
   * @param _source - The module.
   * @param _typescript - TypeScript.
   */
  constructor(private readonly _source: SourceFile, private readonly _typescript: ExtensionTypescript) { }

  /**
   * Writes a literal in the format of the catalogs, its texts escaped and its interpolations as `{name}`.
   *
   * @param literal - The literal.
   * @returns The text.
   */
  public write(literal: StringLiteral | TemplateLiteral): string {
    const { parts, expressions } = readLiteral(literal);
    return parts.map((part, index) => `${index ? `{${this.nameOf(expressions[index - 1])}}` : ''}${escapeMessageText(part)}`).join('');
  }

  /**
   * Gives the name of the placeholder of an expression, listing it when the expression has none yet.
   *
   * @param expression - The expression.
   * @returns The name.
   */
  public nameOf(expression: Expression): string {
    const base = getSource(expression, this._source, this._typescript);
    const { name, added } = this._names.nameOf(base);
    if (added) {
      this.placeholders.push({ name, kind: 'interpolation', expression: base });
    }

    return name;
  }

  /**
   * Gives what a translation writes an expression with.
   *
   * @param expression - The expression.
   * @returns The name of its placeholder and its code.
   */
  public describe(expression: Expression): CodeExpression {
    return { name: this.nameOf(expression), source: expression.getText(this._source), ...(isSequence(expression, this._typescript) && { isSequence: true }) };
  }
}

/**
 * Tells whether an expression is a list of them parted by commas, `a, b`, whose value is the last one.
 *
 * @param expression - The expression.
 * @param typescript - TypeScript.
 * @returns `true` when it is.
 */
function isSequence(expression: Expression, typescript: ExtensionTypescript): boolean {
  return typescript.isBinaryExpression(expression) && expression.operatorToken.kind === typescript.SyntaxKind.CommaToken;
}

/**
 * Reads the texts and the interpolations of a literal.
 *
 * A text with an escape the language does not read (`\\u` with no digits, which only a tag may hold) is its raw text, as
 * `msg` writes it when it runs.
 *
 * @param literal - The literal.
 * @returns The texts, as the code writes them, with an interpolation between two of them.
 */
export function readLiteral(literal: StringLiteral | TemplateLiteral): { readonly parts: readonly string[], readonly expressions: readonly Expression[] } {
  if ('text' in literal) {
    return { parts: [literal.text], expressions: [] };
  }

  const { head, templateSpans } = literal;
  return { parts: [head.text, ...templateSpans.map(span => span.literal.text)], expressions: templateSpans.map(({ expression }) => expression) };
}

/**
 * Gives the source an interpolation is named after: a chain of members, `a.b.c`, or the call with no arguments of one,
 * `a.b()`, written without the parentheses and the types in it (`as`, `satisfies`, `<T>` and `!`), which say nothing of the
 * value a translator reads the name of; any other expression as it is written, but for what wraps it.
 *
 * @param expression - The expression of an interpolation.
 * @param source - The module.
 * @param typescript - TypeScript.
 * @returns The source.
 */
function getSource(expression: Expression, source: SourceFile, typescript: ExtensionTypescript): string {
  return getChain(expression, typescript) ?? unwrap(expression, typescript).getText(source);
}

/**
 * Writes an expression that is a chain of members, or the call with no arguments of one, as `a.b.c` or `a.b()`.
 *
 * @param expression - The expression.
 * @param typescript - TypeScript.
 * @returns The chain, `undefined` for any other expression.
 */
function getChain(expression: Expression, typescript: ExtensionTypescript): string | undefined {
  const node = unwrap(expression, typescript);
  if (typescript.isIdentifier(node)) {
    return node.text;
  }

  if (node.kind === typescript.SyntaxKind.ThisKeyword) {
    return 'this';
  }

  if (typescript.isPropertyAccessExpression(node) && !node.questionDotToken) {
    const object = getChain(node.expression, typescript);
    return object && `${object}.${node.name.text}`;
  }

  if (typescript.isCallExpression(node) && !node.arguments.length && !node.typeArguments && !node.questionDotToken) {
    const callee = getChain(node.expression, typescript);
    return callee && `${callee}()`;
  }

  return undefined;
}

/**
 * Takes the expression out of the parentheses and the types around it: `as`, `satisfies`, `<T>` and `!`.
 *
 * @param expression - The expression of an interpolation.
 * @param typescript - TypeScript.
 * @returns The expression they are around.
 */
function unwrap(expression: Expression, typescript: ExtensionTypescript): Expression {
  let current = expression;
  while (typescript.isParenthesizedExpression(current) || typescript.isAsExpression(current) || typescript.isSatisfiesExpression(current) || typescript.isTypeAssertionExpression(current) || typescript.isNonNullExpression(current)) {
    current = current.expression;
  }

  return current;
}
