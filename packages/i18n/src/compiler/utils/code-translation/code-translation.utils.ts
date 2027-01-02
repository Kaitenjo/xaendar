import type { CodeExpression } from '../../types/code-expression.type';
import type { CodeMessageSite } from '../../types/code-message-site.type';
import type { MessageChoice } from '../../types/message-choice.type';
import type { MessageNode } from '../../types/message-node.type';

/**
 * The characters of a text that a template literal cannot hold as they are: the escape character, the backtick, the `$`
 * opening an interpolation, and the carriage return, which the language reads as a line feed.
 */
const TEMPLATE_ESCAPED = /\\|`|\$(?=\{)|\r/g;

/**
 * Writes the code that stands for a message of code once its translation is applied: a template literal of the text of the
 * translation, with each `{name}` written as the interpolation of the code it stands for.
 *
 * When the translation writes the interpolations in the order the code does, each one as many times, the code is that
 * template literal, the expressions of the code written where the translation puts them:
 *
 * ``msg`Hello, ${name}, you have ${count}.` `` and `Ciao, {name}, hai {count}.` are `` `Ciao, ${(name) ?? ''}, hai ${(count) ?? ''}.` ``.
 *
 * Otherwise the code is an arrow function called at once with the expressions of the code, in the order and as many times as
 * they are written, so that each is evaluated exactly once, in the order the code writes them, whatever the translation does
 * with them (it may move one, repeat one, or not write the second of two that are alike):
 *
 * ``msg`${first()} and ${second()}` `` and `{second} e {first}` are `` ((_0, _1) => `${_1 ?? ''} e ${_0 ?? ''}`)(first(), second()) ``.
 *
 * A `msgPlural` stays a call of the same function, with the forms of the translation, in such an arrow function: a form the
 * language adds writes expressions of the others, and each runs once, in the order of the code.
 *
 * `msgPlural(count, { one: 'One file', other: `${count} files` })` and `{count, plural, one {Un file} other {{count} file}}`
 * are ``((_0) => msgPlural(_0, { one: `Un file`, other: `${_0 ?? ''} file` }))(count)``.
 *
 * @param site - The message and its interpolations.
 * @param translation - The parts of its translation, text and placeholders `{name}`, or the plural alone for a plural:
 *   `checkTranslation` allows nothing else for a message of code.
 * @returns The code of an expression, to put where the `msg` was.
 */
export function writeCodeTranslation(site: CodeMessageSite, translation: readonly MessageNode[]): string {
  const { expressions, callee } = site;
  const byName = (name: string): string => `_${expressions.findIndex(expression => expression.name === name)}`;
  if (callee) {
    const [{ branches }] = translation as readonly [MessageChoice];
    const forms = branches.map(({ selector, nodes }) => `${selector.startsWith('=') ? Number(selector.slice(1)) : selector}: ${toTemplate(nodes, byName)}`);
    return callWithExpressions(`${callee}(_0, { ${forms.join(', ')} })`, expressions);
  }

  const written = translation.filter(node => node.kind === 'argument').map(node => node.name);
  const direct = written.length === expressions.length && written.every((name, index) => name === expressions[index].name);
  if (direct) {
    let index = 0;
    return toTemplate(translation, () => `(${expressions[index++].source})`);
  }

  return callWithExpressions(toTemplate(translation, byName), expressions);
}

/**
 * Writes an arrow function called at once with the interpolations of a message, which its body reads as `_0`, `_1`…: each runs
 * once, in the order the code writes them, out of the function (an `await` and a `yield` stay valid).
 *
 * @param body - The expression the function gives.
 * @param expressions - The interpolations.
 * @returns The code of the call.
 */
export function callWithExpressions(body: string, expressions: readonly CodeExpression[]): string {
  return `((${expressions.map((_, index) => `_${index}`).join(', ')}) => ${body})(${writeExpressions(expressions)})`;
}

/**
 * Writes the interpolations of a message as a list, of arguments or of the items of an array.
 *
 * @param expressions - The interpolations.
 * @returns The list: the comma of `${a, b}`, one value, would part two items, so it is between parentheses.
 */
export function writeExpressions(expressions: readonly CodeExpression[]): string {
  return expressions.map(({ source, isSequence }) => isSequence ? `(${source})` : source).join(', ');
}

/**
 * Writes a template literal from the parts of a translation: `null` and `undefined` are an empty text, as `msg` and the content
 * of an element write them, where a template literal writes their names.
 *
 * @param translation - The parts: texts and placeholders.
 * @param interpolate - Gives the code of the interpolation of a placeholder, by the name in the translation: an operand of `??`.
 * @returns The template literal.
 */
export function toTemplate(translation: readonly MessageNode[], interpolate: (name: string) => string): string {
  let text = '`';
  for (let i = 0; i < translation.length; i++) {
    const node = translation[i] as Extract<MessageNode, { kind: 'text' | 'argument' }>;
    text += node.kind === 'text' ? node.value.replace(TEMPLATE_ESCAPED, character => character === '\r' ? '\\r' : `\\${character}`) : `\${${interpolate(node.name)} ?? ''}`;
  }

  return `${text}\``;
}
