import { MessageSyntaxError } from '../../models/message-syntax-error/message-syntax-error.model';
import type { MessageBranch } from '../../types/message-branch.type';
import type { MessageChoice } from '../../types/message-choice.type';
import type { MessageNode } from '../../types/message-node.type';

/**
 * The characters a `\` escapes in a message.
 */
const ESCAPABLE = '\\{}<';

/**
 * A character of ASCII whitespace of HTML, which the catalog format leaves around the names and the commas of a
 * placeholder.
 */
const WHITESPACE = /[ \t\n\f\r]/;

/**
 * A character of the name in a tag: the number of an element, `<1>`.
 */
const TAG_CHARACTER = /[A-Za-z0-9_]/;

/**
 * What ends the name of a placeholder or the label of a branch.
 */
const NAME_END = /[ \t\n\f\r,{}<>\\]/;

/**
 * Where a message is read from, which tells what ends the run of nodes.
 */
type Place = 'message' | 'branch' | 'element';

/**
 * Reads a message written in the format the catalogs hold: the text of the template with the characters `\`, `{`, `}` and
 * `<` written `\\`, `\{`, `\}` and `\<`, an interpolation as the placeholder `{name}`, a nested element as `<1>…</1>` (or
 * `<1/>` when it holds nothing), and the message of a `@plural` or a `@select` as one ICU message,
 * `{count, plural, =0 {none} one {one} other {{count} items}}`. A `#` is text as any other character: the count of a plural
 * is written `{count}`. A plural or select is written at the top of the message only, and its branches hold no other: the
 * message of a block is exactly one.
 *
 * @example
 * parseMessage('Hello, {user_name}! <1>Open</1> \\{braces\\}');
 * // [text 'Hello, ', argument user_name, text '! ', element 1 holding text 'Open', text ' {braces}']
 *
 * @param text - The message.
 * @param id - The id of the message, which the errors name.
 * @returns The nodes of the message, adjacent texts merged.
 * @throws A `MessageSyntaxError` naming the id and the column when the message is not written in that format.
 */
export function parseMessage(text: string, id?: string): readonly MessageNode[] {
  return new MessageParser(text, id).parse();
}

/**
 * Reads a message on behalf of {@link parseMessage}.
 */
class MessageParser {
  /**
   * The index of the next character to read.
   */
  private _index = 0;

  /**
   * Creates a parser.
   *
   * @param _text - The message.
   * @param _id - The id of the message, which the errors name.
   */
  constructor(private readonly _text: string, private readonly _id: string | undefined) { }

  /**
   * Reads the whole message.
   *
   * @returns Its nodes.
   * @throws A `MessageSyntaxError` when it is not valid.
   */
  public parse(): readonly MessageNode[] {
    return this._readNodes('message', true);
  }

  /**
   * Reads nodes up to what ends them in the place they are in: the end of the message, the `}` closing a branch (left
   * unread) or the `</` of the closing tag of an element (left unread).
   *
   * @param place - Where the nodes are.
   * @param choice - Whether a plural or a select may be written here: at the top of a message only.
   * @returns The nodes, adjacent texts merged.
   * @throws A `MessageSyntaxError` when they are not valid.
   */
  private _readNodes(place: Place, choice: boolean): MessageNode[] {
    const nodes = new Array<MessageNode>();
    let value = '';
    let column = 0;
    const flush = (): void => {
      if (value) {
        nodes.push({ kind: 'text', value, column });
        value = '';
      }
    };

    while (this._index < this._text.length) {
      const character = this._text[this._index];
      if (character === '}' && place === 'branch') {
        break;
      }

      if (character === '<' && this._text[this._index + 1] === '/' && place === 'element') {
        break;
      }

      if (!value) {
        column = this._index + 1;
      }

      if (character === '\\') {
        const escaped = this._text[this._index + 1];
        if (escaped === undefined || !ESCAPABLE.includes(escaped)) {
          this._fail(this._index + 1, 'a \\ is followed by \\, {, } or < to write it as text', 'write \\\\ for a backslash: C:\\\\temp');
        }

        value += escaped;
        this._index += 2;
      } else if (character === '{') {
        flush();
        nodes.push(this._readPlaceholder(choice));
      } else if (character === '}') {
        this._fail(this._index + 1, 'a } closes no placeholder', 'write \\} for a closing brace in the text: use \\{braces\\}');
      } else if (character === '<') {
        flush();
        nodes.push(this._readElement());
      } else {
        value += character;
        this._index++;
      }
    }

    flush();
    return nodes;
  }

  /**
   * Reads what a `{` starts: the placeholder of an interpolation, `{name}`, or a plural or select, `{name, plural, …}`.
   *
   * @param choice - Whether a plural or a select may be written here.
   * @returns The placeholder, or the plural or select.
   * @throws A `MessageSyntaxError` when it is not valid.
   */
  private _readPlaceholder(choice: boolean): MessageNode {
    const column = this._index + 1;
    this._index++;
    this._skipWhitespace();
    const name = this._readName();
    if (!name) {
      this._fail(column, 'a { holds no name', 'write {name} for an interpolation, or \\{ for a brace in the text: {user_name}');
    }

    this._skipWhitespace();
    const next = this._text[this._index];
    if (next === '}') {
      this._index++;
      return { kind: 'argument', name, column };
    }

    if (next !== ',') {
      this._fail(this._index + 1, `{${name} is followed by neither } nor a comma`, `close the placeholder, {${name}}, or write \\{ for a brace in the text`);
    }

    if (!choice) {
      this._fail(column, 'a plural or a select is written alone, around the whole message, never inside a branch or an element', 'one {…} other {{count} items}: write the branches without it');
    }

    this._index++;
    return this._readChoice(name, column);
  }

  /**
   * Reads a plural or a select, from the comma after its selector.
   *
   * @param selector - The name it selects on.
   * @param column - The column of its `{`.
   * @returns The plural or select.
   * @throws A `MessageSyntaxError` when it is not valid.
   */
  private _readChoice(selector: string, column: number): MessageChoice {
    this._skipWhitespace();
    const typeColumn = this._index + 1;
    const type = this._readName();
    if (type !== 'plural' && type !== 'select') {
      this._fail(typeColumn, `${type ? `"${type}" is neither plural nor select` : 'the type of the choice is missing'}`, `write {${selector}, plural, one {…} other {…}} or {${selector}, select, female {…} other {…}}`);
    }

    this._skipWhitespace();
    if (this._text[this._index] !== ',') {
      this._fail(this._index + 1, `a ${type} needs a comma and its branches after its type`, `{${selector}, ${type}, other {…}}`);
    }

    this._index++;
    const branches = new Array<MessageBranch>();
    for (; ;) {
      this._skipWhitespace();
      const next = this._text[this._index];
      if (next === '}') {
        this._index++;
        break;
      }

      branches.push(this._readBranch(type, selector));
    }

    return { kind: type, selector, branches, column };
  }

  /**
   * Reads a branch of a plural or a select: its label and its message between braces.
   *
   * @param type - Whether the branch is one of a plural or of a select.
   * @param selector - The name the plural or select selects on.
   * @returns The branch.
   * @throws A `MessageSyntaxError` when it is not valid.
   */
  private _readBranch(type: 'plural' | 'select', selector: string): MessageBranch {
    const column = this._index + 1;
    const label = this._readName();
    const example = type === 'plural' ? `{${selector}, plural, one {…} other {{${selector}} items}}: the count is written {${selector}}, a # is plain text` : `{${selector}, select, female {…} other {…}}`;
    if (!label) {
      this._fail(column, this._index >= this._text.length ? `the ${type} of ${selector} is not closed` : `a branch of a ${type} starts with its label, not with "${this._text[this._index]}"`, example);
    }

    this._skipWhitespace();
    if (this._text[this._index] !== '{') {
      this._fail(this._index + 1, `the branch ${label} needs its message between braces`, example);
    }

    this._index++;
    const nodes = this._readNodes('branch', false);
    if (this._text[this._index] !== '}') {
      this._fail(column, `the branch ${label} is not closed`, `${label} {…}: close it with a }`);
    }

    this._index++;
    return { selector: label, nodes, column };
  }

  /**
   * Reads what a `<` starts: an element, `<1>…</1>`, or an empty one, `<1/>`.
   *
   * @returns The element.
   * @throws A `MessageSyntaxError` when it is not valid.
   */
  private _readElement(): MessageNode {
    const column = this._index + 1;
    this._index++;
    if (this._text[this._index] === '/') {
      this._fail(column, 'a closing tag closes no element', 'write <1>…</1>, or \\< for a < in the text');
    }

    const start = this._index;
    while (this._index < this._text.length && TAG_CHARACTER.test(this._text[this._index])) {
      this._index++;
    }

    const name = this._text.slice(start, this._index);
    if (!name) {
      this._fail(column, 'a < starts no tag', 'write <1>…</1> or <1/> for an element, or \\< for a < in the text: 1 \\< 2');
    }

    if (this._text.startsWith('/>', this._index)) {
      this._index += 2;
      return { kind: 'element', name, empty: true, children: [], column };
    }

    if (this._text[this._index] !== '>') {
      this._fail(column, `the tag <${name} is not closed with a >`, `<${name}>…</${name}> or <${name}/>`);
    }

    this._index++;
    const children = this._readNodes('element', false);
    const closing = `</${name}>`;
    if (!this._text.startsWith(closing, this._index)) {
      this._fail(this._index >= this._text.length ? column : this._index + 1, this._index >= this._text.length ? `<${name}> is not closed` : `<${name}> is closed by another tag`, `<${name}>…</${name}>`);
    }

    this._index += closing.length;
    return { kind: 'element', name, empty: false, children, column };
  }

  /**
   * Reads a name: a placeholder's, the type of a choice, the label of a branch.
   *
   * @returns The name, empty when what follows is none.
   */
  private _readName(): string {
    const start = this._index;
    while (this._index < this._text.length && !NAME_END.test(this._text[this._index])) {
      this._index++;
    }

    return this._text.slice(start, this._index);
  }

  /**
   * Skips the ASCII whitespace.
   */
  private _skipWhitespace(): void {
    while (this._index < this._text.length && WHITESPACE.test(this._text[this._index])) {
      this._index++;
    }
  }

  /**
   * Fails the reading.
   *
   * @param column - The column the problem is at, from 1.
   * @param problem - What is wrong.
   * @param example - How to write it.
   * @throws Always, a `MessageSyntaxError`.
   */
  private _fail(column: number, problem: string, example: string): never {
    throw new MessageSyntaxError(this._id, column, `${problem}. For example, ${example}`);
  }
}
