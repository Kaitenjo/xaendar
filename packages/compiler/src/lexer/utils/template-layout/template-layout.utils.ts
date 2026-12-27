import { isVoidElement } from '@xaendar/internals';
import { PREFORMATTED_ELEMENTS } from '../../../costants/preformatted-elements.constant';
import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import type { ExtensionLayoutRule } from '../../../extension/types/extension-layout-rule.type';
import type { LayoutAtom } from '../../types/template-layout/layout-atom.type';
import type { LayoutAttribute } from '../../types/template-layout/layout-attribute.type';
import type { LayoutBlock } from '../../types/template-layout/layout-block.type';
import type { LayoutBranch } from '../../types/template-layout/layout-branch.type';
import type { LayoutComment } from '../../types/template-layout/layout-comment.type';
import type { LayoutConditionalBinding } from '../../types/template-layout/layout-conditional-binding.type';
import type { LayoutDirective } from '../../types/template-layout/layout-directive.type';
import type { LayoutElementRef } from '../../types/template-layout/layout-element-ref.type';
import type { LayoutElement } from '../../types/template-layout/layout-element.type';
import type { LayoutEvent } from '../../types/template-layout/layout-event.type';
import type { LayoutItem } from '../../types/template-layout/layout-item.type';
import type { LayoutLet } from '../../types/template-layout/layout-let.type';
import type { LayoutRender } from '../../types/template-layout/layout-render.type';
import type { LayoutTemplateDeclaration } from '../../types/template-layout/layout-template-declaration.type';
import type { Reader } from '../../types/template-layout/reader.type';
import { findClosing, findEnd } from '../balanced-text/balanced-text.utils';
import { isAsciiWhitespace } from '../chars/chars.utils';
import { CLASS_PREFIX, findClassNameEnd } from '../class-name/class-name.utils';
import { getChildrenNamespace, getElementNamespace, readTagName } from '../../../utils/element-namespace/element-namespace.utils';

/**
 * The elements whose content is kept as written, named in lower case: the ones its spaces and line breaks are content of,
 * and the ones holding no markup.
 */
const RAW_ELEMENTS: ReadonlySet<string> = new Set([...PREFORMATTED_ELEMENTS, 'script', 'style']);

/**
 * The branches of a block that need no condition: the ones without one, and the ones whose parentheses are optional,
 * the triggers of a `@hydrate` and of a `@defer`, the times of a `@placeholder` and of a `@loading`, the name of the
 * error of a `@catch` and of an `@error`.
 */
const UNCONDITIONAL_BRANCHES: ReadonlySet<string> = new Set(['else', 'empty', 'default', 'client', 'placeholder', 'try', 'catch', 'loading', 'error', 'hydrate', 'defer']);

/**
 * The branches that may follow the first one of a block, in any order and once each: the `@empty` of a `@for`, the
 * `@placeholder` of a `@client`, the `@catch` of a `@try`, the `@placeholder`, `@loading` and `@error` of a `@defer`,
 * the `@loading` and `@error` of an `@await`.
 */
const FOLLOWING_BRANCHES: ReadonlyMap<string, readonly string[]> = new Map([
  ['for', ['empty']],
  ['client', ['placeholder']],
  ['try', ['catch']],
  ['defer', ['placeholder', 'loading', 'error']],
  ['await', ['loading', 'error']]
]);

/**
 * The name of an element, a directive, an attribute: what is written up to a space, a quote or a character of the syntax.
 *
 * N.B. The spaces are the ones laying out a template (`isAsciiWhitespace`), here and wherever this file reads
 * whitespace, never `\s`: for the lexer a no-break space is part of a name, or the content of a text, and reading it as
 * a space made two attributes of one and dropped a text.
 *
 * N.B. A `@` or a `*` opens an item only where one starts: inside a name the lexer reads them as part of it
 * (`a@@tip` is one attribute, `@@tip*when` one directive), so the name goes on over them. Ended there, the name was
 * written apart from what follows it: a directive the template did not apply.
 */
const NAME = /[^ \t\n\f\r=<>/(){}"'@*][^ \t\n\f\r=<>/(){}"']*/y;

/**
 * What may follow the name of a class in the one of a class binding, a bracket it does not close included.
 */
const NAME_REST = /[^ \t\n\f\r=<>/(){}"']*/y;

/**
 * A character a name goes on over (see {@link NAME}).
 */
const NAME_CHAR = /[^ \t\n\f\r=<>/(){}"']/;

/**
 * What follows `@default` in `@default never;`, the statement closing an exhaustive `@switch`.
 */
const NEVER = /^[ \t\n\f\r]*never[ \t\n\f\r]*;/;

/**
 * The name of an element.
 */
const TAG_NAME = /[^ \t\n\f\r/>(]+/y;

/**
 * How many groups (see `Reader.depth`) the layout of a template nests into one another: the 512 nodes and conditional
 * bindings the parser nests at most (`MAX_DEPTH`), and the groups the reader counts besides them (the content of the
 * template, the items of the innermost tag, the parentheses of its directive).
 *
 * N.B. The reader and the formatter writing the layout walk the groups recursively: a template nesting a thousand of
 * them exhausted the stack, a `RangeError` thrown at the editor asking for a format. One nesting deeper than the
 * parser accepts does not compile: its layout is not read, and it is left as written. Do not raise the limit past
 * what the formatter writes without exhausting the stack (650 conditional bindings nested in a tag).
 */
const MAX_LAYOUT_DEPTH = 520;

/**
 * Thrown when a template is not written in a form its layout can be read from.
 */
class TemplateLayoutError extends Error { }

/**
 * Reads the layout of a template from its text: the elements, the control-flow blocks, the text and interpolations, the
 * comments, with the spaces and line breaks around them as written, so that it can be written again in another layout.
 *
 * Only the syntax that decides the layout is read: the expressions, the values of the attributes and the content of
 * `<pre>`, `<textarea>`, `<script>` and `<style>` are kept as written. The text is not checked: a template that cannot be
 * compiled can be read as long as its tags and blocks are closed.
 *
 * A comment is read where the lexer passes over one and a line may hold it: in a content, among the items of an opening
 * tag, of the parentheses of a directive or of the braces of a conditional binding, between the branches of a block
 * and the cases of a `@switch`. One written elsewhere (in a name, between a keyword and its parentheses or its
 * braces) is not, and the layout cannot be read.
 *
 * @param source - The text of the template, with `\n` line breaks.
 * @param registry - The extensions: the blocks they give a layout for are read as the ones of the compiler, the others
 *   are not read.
 * @returns The content of the template, `undefined` if its layout cannot be read (a tag or a block that is not closed, a
 *   closing tag that doesn't match, a character that is not valid in the text, more groups nested into one another
 *   than `MAX_LAYOUT_DEPTH`).
 */
export function parseTemplateLayout(source: string, registry?: ExtensionRegistry): LayoutAtom[] | undefined {
  try {
    return readContent({ source, position: 0, depth: 0, namespace: 'html', registry }, 'document');
  } catch {
    return undefined;
  }
}

/**
 * Stops the reading of a template whose layout cannot be read.
 *
 * @param message - What is wrong, for the errors thrown while developing.
 * @throws Always.
 */
function fail(message: string): never {
  throw new TemplateLayoutError(message);
}

/**
 * Counts a group among those enclosing what is read next, until the reader leaves it (`reader.depth--`).
 *
 * @param reader - The reader.
 * @throws If `MAX_LAYOUT_DEPTH` groups already enclose it.
 */
function enterGroup(reader: Reader): void {
  if (reader.depth === MAX_LAYOUT_DEPTH) {
    fail('The template nests too many elements, blocks and bindings into one another');
  }

  reader.depth++;
}

/**
 * Skips the spaces and line breaks.
 *
 * @param reader - The reader.
 */
function skipWhitespace(reader: Reader): void {
  while (isAsciiWhitespace(reader.source.charCodeAt(reader.position))) {
    reader.position++;
  }
}

/**
 * Reads a name at the position of the reader.
 *
 * @param reader - The reader.
 * @param pattern - What a name looks like, a sticky pattern.
 * @returns The name.
 * @throws If there is no name at the position.
 */
function readName(reader: Reader, pattern: RegExp): string {
  pattern.lastIndex = reader.position;
  const match = pattern.exec(reader.source);
  if (!match) {
    return fail('A name is expected');
  }

  reader.position += match[0].length;
  return match[0];
}

/**
 * Reads the content of an element, of a block or of the template, up to what closes it.
 *
 * @param reader - The reader, at the start of the content.
 * @param stop - What closes the content: the end of the template, a closing tag or the `}` of a block. The closing tag
 *   and the `}` are not read.
 * @returns The atoms of the content.
 * @throws If the content is not closed, or what closes it is not where it is expected.
 */
function readContent(reader: Reader, stop: 'document' | 'tag' | 'block'): LayoutAtom[] {
  const { source } = reader;
  const atoms = new Array<LayoutAtom>();
  let text = '';
  let closed = false;
  enterGroup(reader);

  while (!closed && reader.position < source.length) {
    const char = source[reader.position];
    if (char === '<' || char === '{' || char === '@' || char === '}') {
      if (text) {
        atoms.push({ kind: 'text', value: text });
        text = '';
      }

      closed = closesContent(reader, stop);
      if (!closed) {
        atoms.push(readAtom(reader));
      }
    } else {
      text += char;
      reader.position++;
    }
  }

  if (text) {
    atoms.push({ kind: 'text', value: text });
  }

  if (stop !== 'document' && !closed) {
    fail('The content is not closed');
  }

  reader.depth--;
  return atoms;
}

/**
 * Tells whether what is at the position of the reader closes the content being read.
 *
 * @param reader - The reader, on a `<`, a `{`, an `@` or a `}`.
 * @param stop - What closes the content.
 * @returns `true` for the `}` closing a block or the closing tag of an element, `false` for what starts an atom.
 * @throws If a `}` or a closing tag is not what closes the content.
 */
function closesContent(reader: Reader, stop: 'document' | 'tag' | 'block'): boolean {
  const { source, position } = reader;
  if (source[position] === '}') {
    return stop === 'block' || fail('A } closes no block');
  }

  if (source.startsWith('</', position)) {
    return stop === 'tag' || fail('A closing tag closes no element');
  }

  return false;
}

/**
 * Reads what starts at the position of the reader: a comment, an element, an interpolation, a block, the render of a
 * template or a `@let`.
 *
 * @param reader - The reader, on a `<`, a `{` or an `@`.
 * @returns The atom.
 * @throws If what starts there is not valid.
 */
function readAtom(reader: Reader): LayoutAtom {
  const { source, position } = reader;
  switch (source[position]) {
    case '{': {
      const end = findClosing(source, position);
      if (end === undefined) {
        return fail('An interpolation is not closed');
      }

      reader.position = end + 1;
      return { kind: 'interpolation', expression: source.slice(position + 1, end) };
    }

    case '@':
      if (source.startsWith('@render', position)) {
        return readRender(reader);
      }

      return source.startsWith('@let', position) ? readLet(reader) : readBlock(reader, readContentBody);

    default:
      return source.startsWith('<!--', position) ? readComment(reader) : readElement(reader);
  }
}

/**
 * Reads the render of a template.
 *
 * @param reader - The reader, on the `@` of `@render`.
 * @returns The render.
 * @throws If the name of the template is not followed by its arguments between parentheses, or they are not closed.
 */
function readRender(reader: Reader): LayoutRender {
  reader.position += '@render'.length;
  skipWhitespace(reader);
  const callee = readName(reader, NAME);
  const { source, position } = reader;
  const end = source[position] === '(' ? findClosing(source, position) : undefined;
  if (end === undefined) {
    return fail('@render needs the arguments of the template between parentheses');
  }

  reader.position = end + 1;
  return { kind: 'render', callee, args: source.slice(position + 1, end) };
}

/**
 * Reads a `@let`.
 *
 * @param reader - The reader, on the `@` of `@let`.
 * @returns The `@let`.
 * @throws If the name is not followed by `=`, or the value is not ended by a `;`.
 */
function readLet(reader: Reader): LayoutLet {
  reader.position += '@let'.length;
  skipWhitespace(reader);
  const name = readName(reader, NAME);
  skipWhitespace(reader);
  const { source, position } = reader;
  const end = source[position] === '=' ? findEnd(source, position + 1, ';') : undefined;
  if (end === undefined) {
    return fail('@let needs its value between = and ;');
  }

  reader.position = end + 1;
  return { kind: 'let', name, value: source.slice(position + 1, end) };
}

/**
 * Reads a comment, which ends where the lexer ends it: at the first `-->` written after its `<!--`, so that `<!-->` and
 * `<!--->` do not close the comment they open.
 *
 * @param reader - The reader, on the `<!--`.
 * @param gap - The whitespace written between the comment and the item, the branch or the case it follows, for one
 *   read where only whitespace is expected. Left out for the comment of a content, whose whitespace is a text, and for
 *   one that follows what opens its group (the name of a tag, a `(`, a `{`), which goes on the first line of the group.
 * @returns The comment, with the spaces before it when it follows something on its line.
 * @throws If the comment is not closed.
 */
function readComment(reader: Reader, gap?: string): LayoutComment {
  const end = reader.source.indexOf('-->', reader.position + '<!--'.length);
  if (end === -1) {
    return fail('A comment is not closed');
  }

  const value = reader.source.slice(reader.position, end + 3);
  reader.position = end + 3;
  return gap === undefined || gap.includes('\n') ? { kind: 'comment', value } : { kind: 'comment', value, gap };
}

/**
 * Reads the comments written between the branches of a block or the cases of a `@switch`, where the lexer passes over
 * them, with the whitespace around them.
 *
 * @param reader - The reader, after what precedes the comments. It is left on what follows them.
 * @param opensGroup - Whether the comments follow the `{` of a `@switch`: the first one then goes on a line of its own,
 *   as the one written after the `{` of a block does.
 * @returns The comments, and whether what follows them is written on a new line.
 * @throws If a comment is not closed.
 */
function readComments(reader: Reader, opensGroup = false): { comments: LayoutComment[], newLine: boolean } {
  const comments = new Array<LayoutComment>();
  for (;;) {
    const start = reader.position;
    skipWhitespace(reader);
    const gap = reader.source.slice(start, reader.position);
    if (!reader.source.startsWith('<!--', reader.position)) {
      return { comments, newLine: gap.includes('\n') };
    }

    comments.push(readComment(reader, opensGroup && !comments.length ? undefined : gap));
  }
}

/**
 * Gives a branch the comments written before it.
 *
 * @param branch - The branch.
 * @param before - The comments read before the keyword of the branch, and whether it is written on a new line.
 * @returns The branch, with the comments if there are any.
 */
function withComments<Body>(branch: LayoutBranch<Body>, before: { comments: LayoutComment[], newLine: boolean }): LayoutBranch<Body> {
  return before.comments.length ? { ...branch, ...before } : branch;
}

/**
 * Reads an element, with its type arguments if it has them, and its content.
 *
 * @param reader - The reader, on the `<`.
 * @returns The element.
 * @throws If the element is not closed, or closed by another one, or its type arguments are not closed.
 */
function readElement(reader: Reader): LayoutElement {
  const { source } = reader;
  reader.position++;
  const name = readName(reader, TAG_NAME);
  let typeArguments: string | undefined;
  if (source[reader.position] === '(') {
    const end = findClosing(source, reader.position);
    if (end === undefined) {
      return fail('The type arguments of an element are not closed');
    }

    typeArguments = source.slice(reader.position + 1, end);
    reader.position = end + 1;
  }

  const items = readItems(reader, 'tag');
  const selfClosing = source.startsWith('/>', reader.position);
  reader.position += selfClosing ? 2 : 1;

  const element: { -readonly [Key in keyof LayoutElement]: LayoutElement[Key] } = { kind: 'element', name, items, selfClosing };
  if (typeArguments !== undefined) {
    element.typeArguments = typeArguments;
  }

  // The parser of the browser names an element whatever the case of its tag: `<PRE>` keeps its content as `<pre>` does,
  // `<SVG>` opens the namespace of SVG. Only an element of HTML is void: a `<param>` or a `<source>` in SVG or MathML,
  // which the compiler refuses, is closed by its end tag for the browser
  const tagName = readTagName(name, reader.namespace);
  const namespace = getElementNamespace(tagName, reader.namespace);
  if (selfClosing || (namespace === 'html' && isVoidElement(tagName))) {
    return element;
  }

  if (RAW_ELEMENTS.has(name.toLowerCase())) {
    const end = source.indexOf(`</${name}`, reader.position);
    if (end === -1) {
      return fail(`<${name}> is not closed`);
    }

    element.raw = source.slice(reader.position, end);
    reader.position = end;
  } else {
    /*
      The children are read in the namespace the parser creates them in, but for an `<annotation-xml>`, whose `encoding`
      is not read: its children are read as MathML, where no element is void, and a template that compiles self-closes
      the void elements of HTML anyway
    */
    const parentNamespace = reader.namespace;
    reader.namespace = getChildrenNamespace(tagName, namespace);
    element.children = readContent(reader, 'tag');
    reader.namespace = parentNamespace;
  }

  reader.position += 2;
  const closingName = readName(reader, TAG_NAME);
  if (closingName !== name) {
    // An element naming a scope is closed by its name alone too: `</acme-button>` closes `<legacy:acme-button>`
    if (closingName !== name.slice(name.indexOf(':') + 1)) {
      fail(`<${name}> is closed by another element`);
    }

    element.closingName = closingName;
  }

  skipWhitespace(reader);
  if (source[reader.position] !== '>') {
    fail('A closing tag is not closed');
  }

  reader.position++;
  return element;
}

/**
 * Reads the content of a block of a template, up to its `}`, which is not read.
 *
 * @param reader - The reader, after the `{`.
 * @returns The atoms of the content.
 */
function readContentBody(reader: Reader): LayoutAtom[] {
  return readContent(reader, 'block');
}

/**
 * Reads the items of an opening tag, of the parentheses of a directive or of the braces of a conditional binding, and
 * the comments written among them.
 *
 * @param reader - The reader, after what opens the items.
 * @param end - What closes them: the `>` or `/>` of the tag, a `)` or a `}`. It is not read.
 * @returns The items.
 * @throws If the items are not closed, or one of them is not valid.
 */
function readItems(reader: Reader, end: 'tag' | 'paren' | 'brace'): LayoutItem[] {
  const { source } = reader;
  const items = new Array<LayoutItem>();
  enterGroup(reader);

  for (;;) {
    const start = reader.position;
    skipWhitespace(reader);
    const char = source[reader.position];
    if (char === undefined) {
      return fail('The items are not closed');
    }

    if (end === 'tag' ? char === '>' || source.startsWith('/>', reader.position) : char === (end === 'paren' ? ')' : '}')) {
      reader.depth--;
      return items;
    }

    items.push(source.startsWith('<!--', reader.position) ? readItemComment(reader, start, !items.length) : readItem(reader));
  }
}

/**
 * Reads a comment written among the items of a tag.
 *
 * N.B. The lexer passes over a comment wherever it reads the next character, inside a name too: `a<!-- -->b="1"` is
 * the attribute `ab`. Written again where it is, after `a` on its line, the comment would send `b` to the next line:
 * two attributes. So a comment written right after a name is not read.
 *
 * @param reader - The reader, on the `<!--`.
 * @param start - Where the whitespace before the comment starts, after what precedes it.
 * @param isFirst - Whether no item precedes the comment, which then goes on a line of its own.
 * @returns The comment.
 * @throws If the comment is not closed, or follows a name without a space between them.
 */
function readItemComment(reader: Reader, start: number, isFirst: boolean): LayoutComment {
  if (start === reader.position && NAME_CHAR.test(reader.source[start - 1])) {
    fail('A comment is written in a name');
  }

  return readComment(reader, isFirst ? undefined : reader.source.slice(start, reader.position));
}

/**
 * Reads an item: an element ref, a directive, a conditional binding, an event, an attribute or the declaration of a
 * template.
 *
 * @param reader - The reader, at the start of the item.
 * @returns The item.
 * @throws If the item is not valid.
 */
function readItem(reader: Reader): LayoutItem {
  const { source, position } = reader;
  if (source[position] === '#') {
    return readElementRef(reader);
  }

  if (source.startsWith('@@', position) || source[position] === '*') {
    return readDirective(reader);
  }

  if (source[position] === '@') {
    const block = readBlock(reader, readItemsBody);
    if (block.keyword !== 'if' && block.keyword !== 'switch') {
      fail(`A conditional binding cannot be a @${block.keyword}`);
    }

    return block as LayoutConditionalBinding;
  }

  return source[position] === '(' ? readEvent(reader) : readAttributeOrDeclaration(reader);
}

/**
 * Reads the items of a conditional binding, up to its `}`, which is not read.
 *
 * @param reader - The reader, after the `{`.
 * @returns The items.
 */
function readItemsBody(reader: Reader): LayoutItem[] {
  return readItems(reader, 'brace');
}

/**
 * Reads the quoted value of an attribute or event.
 *
 * @param reader - The reader, after the `=`.
 * @returns The value as written between the quotes.
 * @throws If the value is not quoted, or the quote is not closed.
 */
function readValue(reader: Reader): string {
  const quote = reader.source[reader.position];
  const end = quote === '"' || quote === '\'' ? reader.source.indexOf(quote, reader.position + 1) : -1;
  if (end === -1) {
    return fail('A value is not quoted');
  }

  const value = reader.source.slice(reader.position + 1, end);
  reader.position = end + 1;
  return value;
}

/**
 * Reads an attribute, with its value if it has one, or the declaration of a template, a name followed by the parameters
 * of the template in parentheses. The name of a two-way binding, `[(value)]`, is read with its parentheses.
 *
 * @param reader - The reader, at the start of the name.
 * @returns The attribute or the declaration.
 * @throws If the parameters of the template, or the name of a two-way binding, are not closed.
 */
function readAttributeOrDeclaration(reader: Reader): LayoutAttribute | LayoutTemplateDeclaration {
  const { source } = reader;
  const name = readAttributeName(reader);
  // Only a template declares a name followed by parentheses
  if (source[reader.position] === '(') {
    const end = findClosing(source, reader.position);
    if (end === undefined) {
      return fail('The parameters of a template are not closed');
    }

    const parameters = source.slice(reader.position + 1, end);
    reader.position = end + 1;
    return { kind: 'declaration', name, parameters };
  }

  if (source[reader.position] !== '=') {
    return { kind: 'attribute', name };
  }

  reader.position++;
  return { kind: 'attribute', name, value: readValue(reader) };
}

/**
 * Reads the name of an attribute: the one of a two-way binding with its parentheses, the one of a class binding with
 * what the name of a class holds (`class.w-1/2`, see `findClassNameEnd`), as the lexer does.
 *
 * @param reader - The reader, at the start of the name.
 * @returns The name.
 * @throws If there is no name, or the one of a two-way binding is not closed.
 */
function readAttributeName(reader: Reader): string {
  const { source, position } = reader;
  if (source.startsWith('[(', position)) {
    return readTwoWayName(reader);
  }

  if (!source.startsWith(CLASS_PREFIX, position)) {
    return readName(reader, NAME);
  }

  reader.position = findClassNameEnd(source, position + CLASS_PREFIX.length);
  readName(reader, NAME_REST);
  return source.slice(position, reader.position);
}

/**
 * Reads the name of a two-way binding, up to the `)]` closing it.
 *
 * @param reader - The reader, on the `[(`.
 * @returns The name, with its brackets and parentheses: `[(value)]`.
 * @throws If the name is not closed.
 */
function readTwoWayName(reader: Reader): string {
  const end = reader.source.indexOf(')]', reader.position);
  if (end === -1) {
    return fail('A two-way binding is not closed');
  }

  const name = reader.source.slice(reader.position, end + 2);
  reader.position = end + 2;
  return name;
}

/**
 * Reads an event binding.
 *
 * @param reader - The reader, on the `(`.
 * @returns The event.
 * @throws If the event is not followed by its quoted handler.
 */
function readEvent(reader: Reader): LayoutEvent {
  const end = reader.source.indexOf(')', reader.position);
  if (end === -1 || reader.source[end + 1] !== '=') {
    return fail('An event is not followed by its handler');
  }

  const name = reader.source.slice(reader.position + 1, end);
  reader.position = end + 2;
  return { kind: 'event', name, value: readValue(reader) };
}

/**
 * Reads an element ref.
 *
 * @param reader - The reader, on the `#`.
 * @returns The element ref.
 */
function readElementRef(reader: Reader): LayoutElementRef {
  reader.position++;
  return { kind: 'ref', name: readName(reader, NAME) };
}

/**
 * Reads a directive or a structural directive, with its type arguments and bindings if it has them.
 *
 * @param reader - The reader, on the `@@` or the `*`.
 * @returns The directive.
 * @throws If its type arguments or its bindings are not closed.
 */
function readDirective(reader: Reader): LayoutDirective {
  const { source } = reader;
  const prefix = source.startsWith('@@', reader.position) ? '@@' : '*';
  reader.position += prefix.length;
  const directive: { -readonly [Key in keyof LayoutDirective]: LayoutDirective[Key] } = { kind: 'directive', prefix, name: readName(reader, NAME) };

  // A `<!--` opens a comment, which the lexer passes over in the name: the items reject it there (`readItemComment`)
  if (source[reader.position] === '<' && !source.startsWith('<!--', reader.position)) {
    const end = findClosing(source, reader.position);
    if (end === undefined) {
      return fail('The type arguments of a directive are not closed');
    }

    directive.typeArguments = source.slice(reader.position + 1, end);
    reader.position = end + 1;
  }

  if (source[reader.position] === '(') {
    reader.position++;
    directive.items = readItems(reader, 'paren');
    reader.position++;
  }

  return directive;
}

/**
 * Reads a control-flow block: an `@if` with its `@else if` and `@else` branches, a `@for`, a `@switch` with its cases, a
 * `@hydrate`, a `@client` with its `@placeholder`, a `@try` with its `@catch`, a `@defer` with its `@placeholder`,
 * `@loading` and `@error`, or an `@await` with its `@loading` and `@error`.
 *
 * @param reader - The reader, on the `@` opening the block.
 * @param readBody - Reads what the braces of a branch hold, up to the `}`, which is left to the caller of the function.
 * @returns The block.
 * @throws If the keyword is not one of a block, or a branch is not valid.
 */
function readBlock<Body>(reader: Reader, readBody: (reader: Reader) => Body): LayoutBlock<Body> {
  reader.position++;
  const keyword = readName(reader, NAME);
  switch (keyword) {
    case 'if':
    case 'for':
    case 'hydrate':
    case 'client':
    case 'try':
    case 'defer':
    case 'await':
      break;

    case 'switch':
      return readSwitch(reader, readBody);

    default: {
      const rule = reader.registry?.getLayoutRule(keyword);
      return rule ? readExtensionBlock(reader, keyword, rule, readBody) : fail(`@${keyword} does not open a block`);
    }
  }

  const branches = [readBranch(reader, keyword, readBody)];
  const following = FOLLOWING_BRANCHES.get(keyword);
  if (following) {
    readFollowingBranches(reader, following, branches, readBody);
  }

  while (keyword === 'if') {
    const afterBlock = reader.position;
    const before = readComments(reader);
    if (!reader.source.startsWith('@else', reader.position)) {
      // The comments are the ones of what holds the block
      reader.position = afterBlock;
      break;
    }

    reader.position++;
    if (readName(reader, NAME) !== 'else') {
      fail('Only an @else follows an @if');
    }

    skipWhitespace(reader);
    const isElseIf = reader.source.startsWith('if', reader.position);
    reader.position += isElseIf ? 2 : 0;
    branches.push(withComments(readBranch(reader, isElseIf ? 'else if' : 'else', readBody), before));
  }

  return { kind: 'block', keyword, branches };
}

/**
 * Reads a block of an extension, as the generic lexer reads it: its keyword, its parameters between parentheses if it
 * takes some, its braces, then the blocks following its content, in any order and once each, or, for a block whose body is
 * its branches, the branches between its braces, one per line as the cases of a `@switch`.
 *
 * @param reader - The reader, after the keyword.
 * @param keyword - The keyword of the block.
 * @param rule - How the extension lays the block out.
 * @param readBody - Reads what the braces of a branch hold.
 * @returns The block.
 * @throws If a branch is not valid.
 */
function readExtensionBlock<Body>(reader: Reader, keyword: string, rule: ExtensionLayoutRule, readBody: (reader: Reader) => Body): LayoutBlock<Body> {
  const following = rule.branches ?? [];
  if (rule.body === 'branches') {
    return readBranchesBlock(reader, keyword, new Map(following.map(branch => [branch.keyword, (branch.parameters ?? 'none') !== 'none'])), false, readBody);
  }

  const branches = [readBranch(reader, keyword, readBody, false, (rule.parameters ?? 'required') !== 'required')];
  const optional = new Set(following.filter(branch => (branch.parameters ?? 'none') !== 'required').map(branch => branch.keyword));
  readFollowingBranches(reader, following.map(branch => branch.keyword), branches, readBody, optional);
  return { kind: 'block', keyword, branches };
}

/**
 * Reads the branches following the first one of a block, in any order and once each, up to a node that is not one of
 * them. The comments written before a branch are read with it.
 *
 * @param reader - The reader, after the first branch.
 * @param keywords - The keywords of the branches that may follow it.
 * @param branches - The branches of the block, filled as they are read.
 * @param readBody - Reads what the braces of a branch hold.
 * @param optional - The keywords of the branches that need no condition, besides the ones of the compiler.
 * @throws If a branch is not valid.
 */
function readFollowingBranches<Body>(reader: Reader, keywords: readonly string[], branches: Array<LayoutBranch<Body>>, readBody: (reader: Reader) => Body, optional?: ReadonlySet<string>): void {
  const remaining = keywords.slice();
  for (;;) {
    const afterBlock = reader.position;
    const before = readComments(reader);
    const index = remaining.findIndex(keyword => reader.source.startsWith(`@${keyword}`, reader.position));
    if (index === -1) {
      // The comments are the ones of what holds the block
      reader.position = afterBlock;
      return;
    }

    const [keyword] = remaining.splice(index, 1);
    reader.position += keyword.length + 1;
    branches.push(withComments(readBranch(reader, keyword, readBody, false, optional?.has(keyword) ?? UNCONDITIONAL_BRANCHES.has(keyword)), before));
  }
}

/**
 * Reads a `@switch` block, after its keyword. A `@default never;` is a branch without body. The comments written
 * before a case are read with it, the ones after the last case with the block.
 *
 * @param reader - The reader, after `@switch`.
 * @param readBody - Reads what the braces of a case hold.
 * @returns The block.
 * @throws If the expression is not between parentheses, or something other than a case or a comment is in the braces.
 */
function readSwitch<Body>(reader: Reader, readBody: (reader: Reader) => Body): LayoutBlock<Body> {
  return readBranchesBlock(reader, 'switch', new Map([['case', true], ['default', false]]), true, readBody);
}

/**
 * Reads a block holding only branches between its braces, after its keyword: a `@switch` with its cases, or a block of
 * an extension. The comments written before a branch are read with it, the ones after the last branch with the block.
 *
 * @param reader - The reader, after the keyword.
 * @param keyword - The keyword of the block.
 * @param allowed - The keywords of the branches it holds, with whether each takes a condition between parentheses.
 * @param switches - Whether the block is a `@switch`, whose `@case` may be stacked on the next one and whose `@default`
 *   may be the statement `@default never;`.
 * @param readBody - Reads what the braces of a branch hold.
 * @returns The block.
 * @throws If the expression is not between parentheses, or something other than a branch or a comment is in the braces.
 */
function readBranchesBlock<Body>(reader: Reader, keyword: string, allowed: ReadonlyMap<string, boolean>, switches: boolean, readBody: (reader: Reader) => Body): LayoutBlock<Body> {
  skipWhitespace(reader);
  const expression = readCondition(reader);
  skipWhitespace(reader);
  expectBrace(reader, '{');

  const branches = new Array<LayoutBranch<Body>>();
  for (;;) {
    const before = readComments(reader, !branches.length);
    if (reader.source[reader.position] === '}') {
      reader.position++;
      const block: LayoutBlock<Body> = { kind: 'block', keyword, expression, branches };
      return before.comments.length ? { ...block, trailingComments: before.comments } : block;
    }

    if (reader.source[reader.position] !== '@') {
      fail(`Only ${switches ? 'cases' : 'branches'} are expected in a @${keyword}`);
    }

    reader.position++;
    const name = readName(reader, NAME);
    const conditional = allowed.get(name);
    if (conditional === undefined) {
      fail(`@${name} is not ${switches ? 'a case' : `a branch of a @${keyword}`}`);
    }

    const never = switches && name === 'default' ? NEVER.exec(reader.source.slice(reader.position)) : null;
    if (never) {
      reader.position += never[0].length;
      branches.push(withComments({ keyword: name, never: true }, before));
    } else {
      branches.push(withComments(readBranch(reader, name, readBody, switches && name === 'case', !conditional), before));
    }
  }
}

/**
 * Tells whether a `@case` is stacked on the next one: another case follows its values, after the comments written
 * between them, which are left to be read with the case they precede.
 *
 * @param reader - The reader, after the values of the case. It is left there.
 * @returns `true` if a keyword follows the case, `false` if its braces do.
 * @throws If a comment is not closed.
 */
function isStacked(reader: Reader): boolean {
  const afterValues = reader.position;
  readComments(reader);
  const stacked = reader.source[reader.position] === '@';
  reader.position = afterValues;
  return stacked;
}

/**
 * Reads a branch of a block, after its keyword: its condition if it has one, and its braces.
 *
 * @param reader - The reader, after the keyword of the branch.
 * @param keyword - The keyword of the branch.
 * @param readBody - Reads what the braces hold.
 * @param stackable - Whether the branch may have no braces, when another branch follows it (a `@case`).
 * @returns The branch.
 * @throws If the condition or the braces are missing or not closed.
 */
function readBranch<Body>(reader: Reader, keyword: string, readBody: (reader: Reader) => Body, stackable = false, unconditional = UNCONDITIONAL_BRANCHES.has(keyword)): LayoutBranch<Body> {
  skipWhitespace(reader);
  const branch: { -readonly [Key in keyof LayoutBranch<Body>]: LayoutBranch<Body>[Key] } = { keyword };
  if (reader.source[reader.position] === '(') {
    branch.condition = readCondition(reader);
    if (stackable && isStacked(reader)) {
      return branch;
    }

    skipWhitespace(reader);
  } else if (!unconditional) {
    fail(`@${keyword} needs a condition`);
  }

  expectBrace(reader, '{');
  branch.body = readBody(reader);
  expectBrace(reader, '}');
  return branch;
}

/**
 * Reads the condition of a branch, between parentheses.
 *
 * @param reader - The reader, on the `(`.
 * @returns The condition as written between the parentheses, without the spaces around it.
 * @throws If the condition is not between parentheses, or is not closed.
 */
function readCondition(reader: Reader): string {
  if (reader.source[reader.position] !== '(') {
    return fail('A condition is expected between parentheses');
  }

  const end = findClosing(reader.source, reader.position);
  if (end === undefined) {
    return fail('A condition is not closed');
  }

  const condition = reader.source.slice(reader.position + 1, end).trim();
  reader.position = end + 1;
  return condition;
}

/**
 * Reads a brace.
 *
 * @param reader - The reader.
 * @param brace - The brace expected.
 * @throws If the brace is not at the position of the reader.
 */
function expectBrace(reader: Reader, brace: '{' | '}'): void {
  if (reader.source[reader.position] !== brace) {
    fail(`A ${brace} is expected`);
  }

  reader.position++;
}
