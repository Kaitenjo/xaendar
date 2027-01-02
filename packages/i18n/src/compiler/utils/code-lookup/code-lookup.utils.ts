import type { CodeMessageSite } from '../../types/code-message-site.type';
import { callWithExpressions, writeExpressions } from '../code-translation/code-translation.utils';
import { compileMessage } from '../compiled-catalog/compiled-catalog.utils';
import { getMessageName } from '../message-names/message-names.utils';
import { parseMessage } from '../message-parser/message-parser.utils';

/**
 * Writes the code that stands for a message of code in a build holding every locale: the call looking its translation up in
 * the catalog of the `locale` signal, with the id of the message (or its name in the build), its text, which is given without a
 * translation, and its interpolations, each evaluated once in the order the code writes them.
 *
 * ``msg`Hello, ${name}!` `` is `_translate("1p7tqbzkkar", ["Hello, ",["name"],"!"], [name])`, and ``msg`Save` `` is
 * `_translate("1zsap8x3yrr", "Save")`.
 *
 * A `msgPlural` is the call of `_translateChoice`, which writes the branch of the number, in an arrow function called with its
 * interpolations: `((_0) => _translateChoice("…", [["count",0,{…}]], _0, { "count": () => _0 }))(count)`.
 *
 * @param site - The message and its interpolations.
 * @param name - The name the module calls `_translate` by, or `_translateChoice` for a plural.
 * @param names - The names of the messages (see `getMessageName`), `undefined` for a build calling them by their ids.
 * @returns The code of an expression, to put where the `msg` was.
 */
export function writeCodeLookup({ message, expressions, callee }: CodeMessageSite, name: string, names?: Readonly<Record<string, string>>): string {
  const { id, text } = message;
  const args = [JSON.stringify(getMessageName(id, names)), JSON.stringify(compileMessage(parseMessage(text, id), id))];
  if (callee) {
    args.push('_0', `{ ${expressions.map((expression, index) => `${JSON.stringify(expression.name)}: () => _${index}`).join(', ')} }`);
    return callWithExpressions(`${name}(${args.join(', ')})`, expressions);
  }

  if (expressions.length) {
    args.push(`[${writeExpressions(expressions)}]`);
  }

  return `${name}(${args.join(', ')})`;
}
