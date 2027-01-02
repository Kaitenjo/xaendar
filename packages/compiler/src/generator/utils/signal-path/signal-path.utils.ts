import { isBinaryExpression, isCallExpression, isConditionalExpression, isIdentifier, isPropertyAccessExpression, type Node, SyntaxKind } from 'typescript';
import { forEachExpressionChild } from '../../../utils/expression-children/expression-children.utils';
import type { SignalPath } from '../../types/signal-path.type';

/**
 * What stands for the dots of a path in the name of a constant (`__if12_users·user`): a character of the names of
 * JavaScript nobody writes in one, so that a message names the path back.
 */
const PATH_DOT = '·';

/**
 * Matches the path of a method of an object whose name asks a question: `posts.hasValue`, `session.isOpen`.
 */
const QUESTION = /\.(?:is|has)\p{Lu}[^.]*$/u;

/**
 * Returns the path of names a call without arguments calls, as an expression reads a signal: `count()`, the one of an
 * object, `users.user()`. Not one after a `?.`, whose object may be missing, nor one asking a question
 * of the object (`posts.hasValue()`, `session.isOpen()`): a boolean has nothing to narrow, and a method typed `this is …`
 * tells TypeScript the type of the object only when it is the call itself that a condition reads.
 *
 * @param node - The node of the expression.
 * @returns The path, `undefined` if the node is not such a call.
 */
export function getSignalPath(node: Node): SignalPath | undefined {
  if (!isCallExpression(node) || node.arguments.length || node.questionDotToken) {
    return undefined;
  }

  const path = readPath(node.expression);
  return path && !QUESTION.test(path.text) ? { ...path, call: node } : undefined;
}

/**
 * Names the constant holding the value of a signal.
 *
 * @param prefix - What starts the name, telling where the constant is declared (`__if12`).
 * @param path - The path the signal is called by.
 * @returns The name.
 */
export function toSignalConstant(prefix: string, path: string): string {
  return `${prefix}_${path.replaceAll('.', PATH_DOT)}`;
}

/**
 * Returns the path a constant holds the value of (see {@link toSignalConstant}).
 *
 * @param name - The name of the constant, without its prefix.
 * @returns The path, as the template writes it.
 */
export function fromSignalConstant(name: string): string {
  return name.replaceAll(PATH_DOT, '.');
}

/**
 * Collects the paths a method is called on in an expression, `posts` of `posts.hasValue()`: what the method tells of its
 * object (`this is`) narrows the calls of the path, not a constant holding its value before the method is called.
 *
 * @param node - The expression, or a node inside it.
 * @param guarded - The paths, filled.
 */
export function collectGuardedPaths(node: Node, guarded: Set<string>): void {
  if (isCallExpression(node) && isPropertyAccessExpression(node.expression)) {
    const path = readPath(node.expression.expression);
    if (path) {
      guarded.add(path.text);
    }
  }

  forEachExpressionChild(node, child => collectGuardedPaths(child, guarded));
}

/**
 * Finds the signals more than one operand of a `? :`, a `&&`, a `||` or a `??` calls, as `user()` in
 * `user() ? user().name : ''`: what the first tells of the value holds in the other ones only when they read it once.
 *
 * @param node - The node.
 * @returns The path of each one, at its first call: none for any other node, and for the paths of {@link collectGuardedPaths}.
 */
export function findRepeatedReads(node: Node): SignalPath[] {
  const operands = getOperands(node);
  if (!operands) {
    return [];
  }

  const first = new Map<string, SignalPath>();
  const repeated = new Map<string, SignalPath>();
  for (let i = 0; i < operands.length; i++) {
    const read = new Map<string, SignalPath>();
    collectReads(operands[i], read);
    for (const [text, path] of read) {
      const earlier = first.get(text);
      if (earlier) {
        repeated.set(text, earlier);
      } else {
        first.set(text, path);
      }
    }
  }

  if (!repeated.size) {
    return [];
  }

  const guarded = new Set<string>();
  collectGuardedPaths(node, guarded);
  return [...repeated.values()].filter(({ text }) => !guarded.has(text));
}

/**
 * Collects the signals a node calls, each one at its first call.
 *
 * @param node - The node.
 * @param read - The paths, by their text, filled.
 */
function collectReads(node: Node, read: Map<string, SignalPath>): void {
  const path = getSignalPath(node);
  if (path && !read.has(path.text)) {
    read.set(path.text, path);
  }

  forEachExpressionChild(node, child => collectReads(child, read));
}

/**
 * Returns the operands of the operators which evaluate one from what another is.
 *
 * @param node - The node.
 * @returns The operands, in order, `undefined` for any other node.
 */
function getOperands(node: Node): Node[] | undefined {
  if (isConditionalExpression(node)) {
    return [node.condition, node.whenTrue, node.whenFalse];
  }

  if (!isBinaryExpression(node)) {
    return undefined;
  }

  switch (node.operatorToken.kind) {
    case SyntaxKind.AmpersandAmpersandToken:
    case SyntaxKind.BarBarToken:
    case SyntaxKind.QuestionQuestionToken:
      return [node.left, node.right];

    default:
      return undefined;
  }
}

/**
 * Reads a path of names, `count` or `users.user`.
 *
 * @param node - The node.
 * @returns The path, `undefined` for anything else, a `?.` included.
 */
function readPath(node: Node): Omit<SignalPath, 'call'> | undefined {
  let text = '';
  let part = node;
  while (isPropertyAccessExpression(part) && !part.questionDotToken && isIdentifier(part.name)) {
    text = `.${part.name.text}${text}`;
    part = part.expression;
  }

  return isIdentifier(part) ? { head: part, text: `${part.text}${text}` } : undefined;
}
