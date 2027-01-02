import { ASTNodeType, PREFORMATTED_ELEMENTS, trimAsciiWhitespace, walkTemplate, type ASTNode, type AttributeNode, type ElementNode, type ExtensionNode, type ExtensionRegistry, type InterpolationNode, type Span } from '@xaendar/compiler/extension';
import { I18N_EXTENSION_NAME } from '../../constants/i18n-extension-name.constant';
import { PlaceholderNames } from '../../models/placeholder-names/placeholder-names.model';
import type { I18nAttributeMarker } from '../../types/i18n-attribute-marker.type';
import type { I18nMarker } from '../../types/i18n-marker.type';
import type { I18nMessage } from '../../types/i18n-message.type';
import type { I18nPlaceholder } from '../../types/i18n-placeholder.type';
import type { MessageSite } from '../../types/message-site.type';
import { getBlockMarker, orderBranches } from '../i18n-block/i18n-block.utils';
import { getI18nData } from '../i18n-data/i18n-data.utils';
import { getMessageId } from '../message-id/message-id.utils';
import { collapseMessageWhitespace, escapeMessageText, tidyMessageText } from '../message-text/message-text.utils';
import { readTemplateLiteral } from '../template-literal/template-literal.utils';
import { assertNoTemplateMsg } from '../template-msg/template-msg.utils';

/**
 * Extracts the messages a template marks with `i18n` and `i18n.<attribute>`, and the ones its `@plural` and `@select`
 * blocks are, in the order they are written: one for the content of each element marked with `i18n`, one for each
 * attribute marked with `i18n.<attribute>` and one for each `@plural` or `@select`, walking the whole template, the
 * blocks, their branches and the templates it declares included.
 *
 * The text of a message is in the format of the catalogs:
 * - the runs of ASCII whitespace of the texts are a single space, and the whole text is trimmed of it, but for the ones a
 *   `<pre>`, a `<listing>`, an `<xmp>` or a `<textarea>` holds, whose whitespace is content: it is kept as it is written;
 * - the characters `\`, `{`, `}` and `<` of the texts are written `\\`, `\{`, `\}` and `\<`;
 * - an interpolation is `{name}`: its name is `a_b_c` for a chain of members `a.b.c` or `a.b().c()`, the one of the first
 *   argument for a call, `paid` for `formatCurrency(paid, 'EUR')`, the one of `a` for `a ?? b`, and `INTERPOLATION` for an
 *   expression that gives none, a number appended to the names the message
 *   gives to different expressions (`a_b_1`, `INTERPOLATION_1`…); the same expression is one placeholder, and a cast
 *   (`as Type`) is ignored;
 * - an element nested in the content is `<N>…</N>`, or `<N/>` when it holds nothing, N its number among the elements
 *   of the message, from 1, in the order they open;
 * - the message of an attribute is its static value, tidied and escaped the same way, or the template literal it is bound to,
 *   each value a placeholder; the one of an element inside a message is a message of its own;
 * - the message of a `@plural` or a `@select` is one text in ICU MessageFormat: `{count, plural, =0 {…} one {…} other {…}}`
 *   or `{user_gender, select, female {…} other {…}}`, the selector named as an interpolation of its expression, the
 *   branches written in canonical order (the `@case`s in the order they are written, then `zero`, `one`, `two`, `few`,
 *   `many` and `other`) whatever the order of the template, each one a message of its own (its text tidied and escaped, its
 *   interpolations and elements placeholders), the elements numbered through the whole message in the order the text
 *   writes them. A `#` is text as any other character: the message never writes the number of a branch with it.
 *
 * The id of a message is the one its marker names (`@@id`), else the digest of its text, preceded by its meaning and a
 * separator when it has one: the description does not enter it.
 *
 * @param ast - The top-level nodes of the template, as the parser gives them.
 * @param registry - The extensions the template was parsed with, which tell what the nodes of an extension hold: without
 *   it the content of a block of another extension is not walked.
 * @returns The messages, in the order they are written.
 * @throws An `Error` carrying its span as `cause` when an expression reads `msg` of `@xaendar/i18n`, which marks the
 *   messages of the code: the template would show a text no catalog holds.
 */
export function extractMessages(ast: readonly ASTNode[], registry?: ExtensionRegistry): I18nMessage[] {
  assertNoTemplateMsg(ast, registry);
  return collectMessageSites(ast, registry).map(({ message }) => message);
}

/**
 * Finds the messages of a template as {@link extractMessages} does, each with the node holding it and the node of each of
 * its placeholders: what a translation of the message is built from. The nodes are the ones of `ast`, not copies. It never
 * throws for a template the parser accepted: the editor asks for the messages of one that has other mistakes too.
 *
 * @param ast - The top-level nodes of the template, as the parser gives them.
 * @param registry - The extensions the template was parsed with.
 * @returns The messages with their sites, in the order they are written.
 */
export function collectMessageSites(ast: readonly ASTNode[], registry?: ExtensionRegistry): MessageSite[] {
  const sites = new Array<MessageSite>();
  // The last element met whose whitespace is content: the nodes in its span are the ones inside it
  let preformatted: Span = { start: 0, end: 0 };
  const isInside = ({ span: { start } }: ASTNode): boolean => start >= preformatted.start && start < preformatted.end;
  walkTemplate(ast, [], {
    element: node => {
      if (!isInside(node) && isPreformatted(node)) {
        preformatted = node.span;
      }

      collectElementSites(node, isInside(node), sites);
    },
    extensionNode: node => collectBlockSite(node, isInside(node), sites)
  }, false, registry);
  return sites;
}

/**
 * Finds the attribute an `i18n.<attribute>` marker marks.
 *
 * @param element - The element holding the attribute.
 * @param name - The name the marker writes after `i18n.`.
 * @returns The attribute: the parser ensured the element writes it, a letter's case aside.
 */
export function findMarkedAttribute(element: ElementNode, name: string): AttributeNode {
  const key = name.toLowerCase();
  return element.attributes.find(({ name: written, attribute }) => (attribute ?? written).toLowerCase() === key)!;
}

/**
 * Finds the ids that messages with different texts or meanings share, which the catalogs could not tell apart: the
 * messages naming the same id by hand (`@@id`), since the digest of two different ones is not the same (but for the
 * collisions of a hash).
 *
 * @param messages - The messages of one or more templates.
 * @returns The ids shared by messages that differ in their text or their meaning, in the order they first conflict.
 */
export function findConflictingMessages(messages: readonly I18nMessage[]): string[] {
  const first = new Map<string, I18nMessage>();
  const conflicts = new Set<string>();
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];
    const previous = first.get(message.id);
    if (!previous) {
      first.set(message.id, message);
    } else if (previous.text !== message.text || previous.meaning !== message.meaning) {
      conflicts.add(message.id);
    }
  }

  return [...conflicts];
}

/**
 * Tells whether the whitespace an element holds is content (see `PREFORMATTED_ELEMENTS`).
 *
 * @param element - The element.
 * @returns `true` for a `<pre>`, a `<textarea>` and the like.
 */
function isPreformatted({ tagName }: ElementNode): boolean {
  return PREFORMATTED_ELEMENTS.has(tagName);
}

/**
 * Finds the messages of an element, in the order their markers are written, and adds them to the list.
 *
 * @param element - The element.
 * @param preformatted - Whether the whitespace it holds is content: it is a `<pre>`, or inside one.
 * @param sites - The messages found so far.
 */
function collectElementSites(element: ElementNode, preformatted: boolean, sites: MessageSite[]): void {
  const { i18n, i18nAttributes } = getI18nData(element) ?? {};
  if (!i18n && !i18nAttributes) {
    return;
  }

  // The markers are attributes of the start tag: they are in the order they are written
  const markers = [...(i18n ? [i18n] : []), ...(i18nAttributes ?? [])].sort((a, b) => a.span.start - b.span.start);
  for (let i = 0; i < markers.length; i++) {
    const marker = markers[i];
    sites.push(marker === i18n ? extractTextMessage(element, marker, preformatted) : extractAttributeMessage(element, marker as I18nAttributeMarker));
  }
}

/**
 * Builds the message of the content of an element marked with `i18n`.
 *
 * @param element - The element.
 * @param marker - Its `i18n` marker.
 * @param preformatted - Whether the whitespace of the content is content too.
 * @returns The message with its site.
 */
function extractTextMessage(element: ElementNode, marker: I18nMarker, preformatted: boolean): MessageSite {
  const builder = new MessageBuilder(preformatted);
  const { text, source } = builder.collect(element.children);
  return { message: toMessage('text', text, marker, builder.placeholders), source, owner: element, nodes: builder.nodes };
}

/**
 * Builds the message of an attribute marked with `i18n.<attribute>`: its static value, or the template literal it is bound to.
 *
 * @param element - The element holding the attribute.
 * @param marker - Its `i18n.<attribute>` marker.
 * @returns The message with its site.
 */
function extractAttributeMessage(element: ElementNode, marker: I18nAttributeMarker): MessageSite {
  const { value } = findMarkedAttribute(element, marker.attribute);
  // The parser ensured it: an expression is a template literal with texts
  const { texts, values } = typeof value === 'string' ? { texts: [value], values: [] } : readTemplateLiteral(value)!;
  const builder = new MessageBuilder(false);
  const source = texts.map((text, index) => `${index ? `{${builder.nameOf(values[index - 1].expression.getText(), values[index - 1])}}` : ''}${escapeMessageText(text)}`).join('');
  return { message: { ...toMessage('attribute', tidyMessageText(source), marker, builder.placeholders), attribute: marker.attribute }, source, owner: element, nodes: builder.nodes };
}

/**
 * Builds the message of a `@plural` or a `@select`, in ICU MessageFormat, and adds it to the list: a node of another
 * extension holds none.
 *
 * @param node - The node of an extension.
 * @param preformatted - Whether the whitespace of the branches is content: the block is inside a `<pre>`.
 * @param sites - The messages found so far.
 */
function collectBlockSite(node: ExtensionNode, preformatted: boolean, sites: MessageSite[]): void {
  if (node.extension !== I18N_EXTENSION_NAME) {
    return;
  }

  const [selector] = node.parameters;
  const builder = new MessageBuilder(preformatted);
  // The selector is the first placeholder: a branch writing the same expression shares it, and a translation may write it
  // where the source does not, so it has an interpolation of its own
  const name = builder.nameOf(selector.text, { type: ASTNodeType.Interpolation, expression: selector.expression, span: selector.span });
  const branches = orderBranches(node).map(({ branch, selector: form }) => ({ form, ...builder.collect(branch.children) }));
  const write = (key: 'text' | 'source'): string => `{${name}, ${node.kind}, ${branches.map(branch => `${branch.form} {${branch[key]}}`).join(' ')}}`;
  const marker = getBlockMarker(node) ?? { span: { start: node.span.start, end: node.parameters[node.parameters.length - 1].span.end } };
  sites.push({ message: toMessage(node.kind as 'plural' | 'select', write('text'), marker, builder.placeholders), source: write('source'), owner: node, nodes: builder.nodes });
}

/**
 * Gives a message its id and puts together its parts.
 *
 * @param kind - What the message is.
 * @param text - Its text.
 * @param marker - The marker of the message.
 * @param placeholders - Its placeholders.
 * @returns The message.
 */
function toMessage(kind: I18nMessage['kind'], text: string, { meaning, description, id, span }: I18nMarker, placeholders: readonly I18nPlaceholder[]): I18nMessage {
  return {
    id: getMessageId(text, meaning, id),
    kind,
    text,
    ...(meaning !== undefined && { meaning }),
    ...(description !== undefined && { description }),
    explicitId: id !== undefined,
    placeholders,
    span
  };
}

/**
 * Writes the text of a message from the nodes of its content, and lists its placeholders.
 */
class MessageBuilder {
  /**
   * The interpolations and the nested elements met so far.
   */
  public readonly placeholders = new Array<I18nPlaceholder>();
  /**
   * The node of each placeholder, by name: the first interpolation naming it, the element.
   */
  public readonly nodes = new Map<string, InterpolationNode | ElementNode>();
  /**
   * The text written so far, as the template writes it.
   */
  private _source = '';
  /**
   * The text written so far, as the catalogs hold it.
   */
  private _text = '';
  /**
   * The names given to the interpolations.
   */
  private readonly _names = new PlaceholderNames();
  /**
   * The number of elements met so far.
   */
  private _elements = 0;

  /**
   * Creates the builder of a message.
   *
   * @param _preformatted - Whether its whitespace is content, as in a `<pre>`.
   */
  constructor(private readonly _preformatted: boolean) { }

  /**
   * Writes the content of a message, or of a branch of the one of a block, which is a message of its own inside it: the
   * placeholders and the numbers of the elements go on from the ones of the branches before it.
   *
   * @param nodes - The text, the interpolations and the elements of the message, as the parser allows no other.
   * @returns Its text as the catalogs hold it, and as the template writes it.
   */
  public collect(nodes: readonly ASTNode[]): { readonly text: string, readonly source: string } {
    this._text = this._source = '';
    this._addNodes(nodes, this._preformatted);
    return { text: this._preformatted ? this._text : trimAsciiWhitespace(this._text), source: this._source };
  }

  /**
   * Gives the name of the placeholder of an interpolation, listing it when its expression has none yet.
   *
   * @param source - The source of its expression.
   * @param node - The interpolation, which stands for the placeholder in a translation when it is the first to name it.
   * @returns The name.
   */
  public nameOf(source: string, node: InterpolationNode): string {
    const { name, added } = this._names.nameOf(source);
    if (added) {
      this.nodes.set(name, node);
      this.placeholders.push({ name, kind: 'interpolation', expression: source });
    }

    return name;
  }

  /**
   * Writes nodes of the content of a message.
   *
   * @param nodes - The nodes.
   * @param preformatted - Whether their whitespace is content.
   */
  private _addNodes(nodes: readonly ASTNode[], preformatted: boolean): void {
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      switch (node.type) {
        case ASTNodeType.Text: {
          const source = escapeMessageText(node.value);
          // The line breaks of a file saved on Windows are the ones of any other: the id of the message is the same
          this._write(source, preformatted ? source.replaceAll('\r\n', '\n') : collapseMessageWhitespace(source));
          break;
        }

        case ASTNodeType.Interpolation:
          this._write(`{${this.nameOf(node.expression.getText(), node)}}`);
          break;

        case ASTNodeType.Element: {
          const name = String(++this._elements);
          this.nodes.set(name, node);
          const empty = node.children.length === 0;
          this.placeholders.push({ name, kind: 'element', tag: node.tagName, empty });
          if (empty) {
            this._write(`<${name}/>`);
          } else {
            this._write(`<${name}>`);
            this._addNodes(node.children, preformatted || isPreformatted(node));
            this._write(`</${name}>`);
          }
          break;
        }
      }
    }
  }

  /**
   * Adds a part of the message to its texts.
   *
   * @param source - The part, as the template writes it.
   * @param text - The part, as the catalogs hold it. Defaults to `source`.
   */
  private _write(source: string, text = source): void {
    this._source += source;
    this._text += text;
  }
}
