import { findContentEnd, findContentStart } from '@xaendar/compiler/extension';
import type { CompiledCatalog } from '../../../types/compiled-catalog.type';
import type { CompiledMessage } from '../../../types/compiled-message.type';
import type { CompiledPart } from '../../../types/compiled-part.type';
import { MESSAGE_ID } from '../../constants/message-id.constant';
import { MessageSyntaxError } from '../../models/message-syntax-error/message-syntax-error.model';
import type { MessageNode } from '../../types/message-node.type';
import { getMessageName } from '../message-names/message-names.utils';
import { parseMessage } from '../message-parser/message-parser.utils';
import { collapseMessageWhitespace } from '../message-text/message-text.utils';

/**
 * The number of an element, the name of its tag in a message.
 */
const ELEMENT_NUMBER = /^[1-9]\d*$/;

/**
 * Compiles the translations of a locale into the form the browser reads (see `CompiledCatalog`), so that it never parses
 * the format of the catalogs: plain JSON, a text for a message that is only one, else the list of its parts.
 *
 * The whitespace is settled here, never in the browser, so that the text is the one a build in that locale renders: the
 * entry of an id is the text of a template, its runs of ASCII whitespace a single space and none at its ends (at the ones
 * of each branch, for a plural or a select), and a message without elements nor branches, which a `msg` may be, has a second entry when they change
 * it, its id followed by `=` (a character no id holds), with the text as it is written.
 *
 * An empty translation is a missing one: it has no entry, and the text of the code is shown. A key that is no id of a message
 * is refused: `<id>=` would be read as the exact text of `<id>`, whose translation is the one checked against the code.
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
      const nodes = parseMessage(text, id);
      const message = compileMessage(nodes, id);
      compiled.push([name, message]);
      const exact = nodes.every(({ kind }) => kind === 'text' || kind === 'argument') ? compileMessage(nodes, id, true) : message;
      if (JSON.stringify(exact) !== JSON.stringify(message)) {
        compiled.push([`${name}=`, exact]);
      }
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
 * @param exact - Whether the text is kept as it is written, as `msg` does, instead of as a template renders it: its runs of
 *   ASCII whitespace a single space, and none at its ends. Defaults to `false`.
 * @returns The compiled message.
 * @throws A `MessageSyntaxError` for an element whose tag is no number.
 */
export function compileMessage(nodes: readonly MessageNode[], id: string, exact = false): CompiledMessage {
  const parts = compileParts(nodes, id, exact);
  if (!exact) {
    trimEnds(parts);
  }

  return toMessage(parts);
}

/**
 * Compiles some parts of a message, the whitespace at their ends left.
 *
 * @param nodes - The parts.
 * @param id - The id of the message.
 * @param exact - Whether the texts are kept as they are written.
 * @returns The compiled parts.
 * @throws A `MessageSyntaxError` for an element whose tag is no number.
 */
function compileParts(nodes: readonly MessageNode[], id: string, exact: boolean): CompiledPart[] {
  return nodes.map((node): CompiledPart => {
    switch (node.kind) {
      case 'text':
        return exact ? node.value : collapseMessageWhitespace(node.value);

      case 'argument':
        return [node.name];

      case 'element': {
        if (!ELEMENT_NUMBER.test(node.name)) {
          throw new MessageSyntaxError(id, node.column, `<${node.name}> is no element: the tag of one is its number in the message. For example, <1>…</1>`);
        }

        return node.children.length ? [Number(node.name), toMessage(compileParts(node.children, id, exact))] : [Number(node.name)];
      }

      default:
        // The browser looks an exact value up by its number: `=1.0` is `=1`
        return [node.selector, node.kind === 'plural' ? 0 : 1, Object.fromEntries(node.branches.map(({ selector, nodes: content }) => [node.kind === 'plural' && selector.startsWith('=') ? `=${Number(selector.slice(1))}` : selector, compileMessage(content, id, exact)]))];
    }
  });
}

/**
 * Removes the whitespace at the ends of a message, and the texts it leaves empty.
 *
 * @param parts - The parts of the message, changed.
 */
function trimEnds(parts: CompiledPart[]): void {
  const last = parts[parts.length - 1];
  if (typeof last === 'string') {
    parts.splice(-1, 1, ...withoutEmpty(last.slice(0, findContentEnd(last))));
  }

  const [first] = parts;
  if (typeof first === 'string') {
    parts.splice(0, 1, ...withoutEmpty(first.slice(findContentStart(first))));
  }
}

/**
 * Gives the parts a text is: none for an empty one.
 *
 * @param text - The text.
 * @returns The text alone, or nothing.
 */
function withoutEmpty(text: string): string[] {
  return text ? [text] : [];
}

/**
 * Gives the message some parts are: a text for the ones that are only one, or none.
 *
 * @param parts - The parts.
 * @returns The message.
 */
function toMessage(parts: readonly CompiledPart[]): CompiledMessage {
  const [first = ''] = parts;
  return parts.length < 2 && typeof first === 'string' ? first : parts;
}
