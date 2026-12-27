import type { CodeMessageSite } from '../../types/code-message-site.type';
import { compileMessage } from '../compiled-catalog/compiled-catalog.utils';
import { getMessageName } from '../message-names/message-names.utils';
import { parseMessage } from '../message-parser/message-parser.utils';

/**
 * Writes the code that stands for a message of code in a build holding every locale: the call looking its translation up in
 * the catalog of the `locale` signal, with the id of the message (or its name in the build), its text, which is given without a
 * translation, and its interpolations, each evaluated once in the order the code writes them.
 *
 * ``msg`Hello, ${name}!` `` is `_translateExact("1p7tqbzkkar", ["Hello, ",["name"],"!"], [name])`, and ``msg`Save` `` is
 * `_translateExact("1zsap8x3yrr", "Save")`.
 *
 * @param site - The message and its interpolations.
 * @param name - The name the module calls `_translateExact` by.
 * @param names - The names of the messages (see `getMessageName`), `undefined` for a build calling them by their ids.
 * @returns The code of an expression, to put where the `msg` was.
 */
export function writeCodeLookup({ message, expressions }: CodeMessageSite, name: string, names?: Readonly<Record<string, string>>): string {
  const { id, text } = message;
  const args = [JSON.stringify(getMessageName(id, names)), JSON.stringify(compileMessage(parseMessage(text, id), id, true))];
  if (expressions.length) {
    // A comma would part the items of the array: `${a, b}` is one value
    args.push(`[${expressions.map(({ source, isSequence }) => isSequence ? `(${source})` : source).join(', ')}]`);
  }

  return `${name}(${args.join(', ')})`;
}
