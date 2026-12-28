import type { CompiledCatalog } from '../../../types/compiled-catalog.type';
import type { CompiledMessage } from '../../../types/compiled-message.type';
import type { CompiledPart } from '../../../types/compiled-part.type';
import { MESSAGE_ID } from '../../constants/message-id.constant';
import { MessageSyntaxError } from '../../models/message-syntax-error/message-syntax-error.model';
import type { MessageNode } from '../../types/message-node.type';
import { getMessageName } from '../message-names/message-names.utils';
import { parseMessage } from '../message-parser/message-parser.utils';

/**
 * The number of an element, the name of its tag in a message.
 */
const ELEMENT_NUMBER = /^[1-9]\d*$/;

/**
 * Compiles the translations of a locale into the form the browser reads (see `CompiledCatalog`), so that it never parses
 * the format of the catalogs: plain JSON, a text for a message that is only one, else the list of its parts.
 *
 * The whitespace of a translation is the one the catalog writes, as in a build in that locale. An empty translation is a
 * missing one: it has no entry, and the text of the code is shown. A key that is no id of a message is refused: no code can
 * look it up.
 *
 * @example
 * compileCatalog({ title: 'Ciao', hello: 'Ciao, {name}! <1>Apri</1>', later: '' });
 * // { title: 'Ciao', hello: ['Ciao, ', ['name'], '! ', [1, 'Apri']] }
 *
 * @param catalog - The translations by id of message, in the format of the catalogs (see `extractMessages`).
 * @param names - The name of each message in the build (see `nameMessages`), the ones the extension is given: the entries are then
 *   by name, and a message without one, which no code can look up, has none. Without it they are by id.
 * @returns The compiled catalog.
 * @throws If a key is no id of a message, naming it (its control characters as escapes: a build prints the error in a terminal,
 *   which would run them), or if a translation is not a text or is not written in the format of the catalogs (a
 *   `MessageSyntaxError`), naming the id of its message.
 */
export function compileCatalog(catalog: Readonly<Record<string, string>>, names?: Readonly<Record<string, string>>): CompiledCatalog {
  const compiled = new Array<[string, CompiledMessage]>();
  const ids = Object.keys(catalog);
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (!MESSAGE_ID.test(id)) {
      const key = id.replace(/\p{Cc}/gu, character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
      throw new Error(`"${key}" is not a valid id of a message, which holds letters, digits and _ . : - only: remove it, or write the id its message has in the code`);
    }

    const text: unknown = catalog[id];
    if (typeof text !== 'string') {
      throw new Error(`The translation of the message "${id}" is a text: write it as one, "${id}": "Ciao, {name}!"`);
    }

    const name = getMessageName(id, names);
    if (text && name) {
      compiled.push([name, compileMessage(parseMessage(text, id), id)]);
    }
  }

  // Not by assignment: an id may be `__proto__`
  return Object.fromEntries(compiled);
}

/**
 * Compiles a message, or what an element or a branch of it holds.
 *
 * @param nodes - The parts of the message, as `parseMessage` reads them.
 * @param id - The id of the message, which the errors name.
 * @returns The compiled message.
 * @throws A `MessageSyntaxError` for an element whose tag is no number.
 */
export function compileMessage(nodes: readonly MessageNode[], id: string): CompiledMessage {
  const parts = nodes.map(node => compilePart(node, id));
  const [first = ''] = parts;
  return parts.length < 2 && typeof first === 'string' ? first : parts;
}

/**
 * Compiles a part of a message.
 *
 * @param node - The part.
 * @param id - The id of the message.
 * @returns The compiled part.
 * @throws A `MessageSyntaxError` for an element whose tag is no number.
 */
function compilePart(node: MessageNode, id: string): CompiledPart {
  switch (node.kind) {
    case 'text':
      return node.value;

    case 'argument':
      return [node.name];

    case 'element':
      if (!ELEMENT_NUMBER.test(node.name)) {
        throw new MessageSyntaxError(id, node.column, `<${node.name}> is no element: the tag of one is its number in the message. For example, <1>…</1>`);
      }

      return node.children.length ? [Number(node.name), compileMessage(node.children, id)] : [Number(node.name)];

    default:
      // The browser looks an exact value up by its number: `=1.0` is `=1`
      return [node.selector, node.kind === 'plural' ? 0 : 1, Object.fromEntries(node.branches.map(({ selector, nodes }) => [node.kind === 'plural' && selector.startsWith('=') ? `=${Number(selector.slice(1))}` : selector, compileMessage(nodes, id)]))];
  }
}
