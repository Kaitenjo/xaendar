import { ASTNodeType, walkTemplate, type ASTNode, type AttributeNode, type ElementNode, type ExtensionNode, type ExtensionRegistry, type InterpolationNode } from '@xaendar/compiler/extension';
import { I18N_EXTENSION_NAME } from '../../constants/i18n-extension-name.constant';
import type { I18nAttributeMarker } from '../../types/i18n-attribute-marker.type';
import type { I18nMarker } from '../../types/i18n-marker.type';
import type { I18nMessage } from '../../types/i18n-message.type';
import type { I18nPlaceholder } from '../../types/i18n-placeholder.type';
import type { MessageSite } from '../../types/message-site.type';
import { digest } from '../digest/digest.utils';
import { getBlockMarker, orderBranches } from '../i18n-block/i18n-block.utils';
import { getI18nData } from '../i18n-data/i18n-data.utils';
import { escapeMessageText, getExpressionKey, getPlaceholderBase, tidyMessageText } from '../message-text/message-text.utils';

/**
 * The separator of the meaning and the text of a message in what its id is the digest of: a character the text of a
 * template does not hold by chance (U+241F, the symbol for the unit separator).
 */
const MEANING_SEPARATOR = '\u241F';

/**
 * Extracts the messages a template marks with `i18n` and `i18n.<attribute>`, and the ones its `@plural` and `@select`
 * blocks are, in the order they are written: one for the content of each element marked with `i18n`, one for each
 * attribute marked with `i18n.<attribute>` and one for each `@plural` or `@select`, walking the whole template, the
 * blocks, their branches and the templates it declares included.
 *
 * The text of a message is in the format of the catalogs:
 * - the runs of ASCII whitespace of the texts are a single space, and the whole text is trimmed of it;
 * - the characters `\`, `{`, `}` and `<` of the texts are written `\\`, `\{`, `\}` and `\<`;
 * - an interpolation is `{name}`: its name is `a_b_c` for a chain of members `a.b.c`, `a_b` for the call with no
 *   arguments of one, `a.b()`, and `INTERPOLATION` for any other expression, a number appended to the names the message
 *   gives to different expressions (`a_b_1`, `INTERPOLATION_1`…); the same expression is one placeholder, and a cast
 *   (`as Type`) is ignored;
 * - an element nested in the content is `<N>…</N>`, or `<N/>` when it holds nothing, N its number among the elements
 *   of the message, from 1, in the order they open;
 * - the message of an attribute is its static value, tidied and escaped the same way, with no placeholder;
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
 */
export function extractMessages(ast: readonly ASTNode[], registry?: ExtensionRegistry): I18nMessage[] {
  return collectMessageSites(ast, registry).map(({ message }) => message);
}

/**
 * Finds the messages of a template as {@link extractMessages} does, each with the node holding it and the node of each of
 * its placeholders: what a translation of the message is built from. The nodes are the ones of `ast`, not copies.
 *
 * @param ast - The top-level nodes of the template, as the parser gives them.
 * @param registry - The extensions the template was parsed with.
 * @returns The messages with their sites, in the order they are written.
 */
export function collectMessageSites(ast: readonly ASTNode[], registry?: ExtensionRegistry): MessageSite[] {
  const sites = new Array<MessageSite>();
  walkTemplate(ast, [], { element: node => collectElementSites(node, sites), extensionNode: node => collectBlockSite(node, sites) }, false, registry);
  return sites;
}

/**
 * Finds the static attribute an `i18n.<attribute>` marker marks.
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
 * Finds the messages of an element, in the order their markers are written, and adds them to the list.
 *
 * @param element - The element.
 * @param sites - The messages found so far.
 */
function collectElementSites(element: ElementNode, sites: MessageSite[]): void {
  const { i18n, i18nAttributes } = getI18nData(element) ?? {};
  if (!i18n && !i18nAttributes) {
    return;
  }

  // The markers are attributes of the start tag: they are in the order they are written
  const markers = [...(i18n ? [i18n] : []), ...(i18nAttributes ?? [])].sort((a, b) => a.span.start - b.span.start);
  for (let i = 0; i < markers.length; i++) {
    const marker = markers[i];
    sites.push(marker === i18n ? extractTextMessage(element, marker) : extractAttributeMessage(element, marker as I18nAttributeMarker));
  }
}

/**
 * Builds the message of the content of an element marked with `i18n`.
 *
 * @param element - The element.
 * @param marker - Its `i18n` marker.
 * @returns The message with its site.
 */
function extractTextMessage(element: ElementNode, marker: I18nMarker): MessageSite {
  const builder = new MessageBuilder();
  builder.addNodes(element.children);
  return { message: toMessage('text', tidyMessageText(builder.text), marker, builder.placeholders), owner: element, nodes: builder.nodes };
}

/**
 * Builds the message of an attribute marked with `i18n.<attribute>`: its static value.
 *
 * @param element - The element holding the attribute.
 * @param marker - Its `i18n.<attribute>` marker.
 * @returns The message with its site.
 */
function extractAttributeMessage(element: ElementNode, marker: I18nAttributeMarker): MessageSite {
  // The parser ensured it: the element writes a static attribute with a value
  const { value } = findMarkedAttribute(element, marker.attribute);
  return { message: { ...toMessage('attribute', tidyMessageText(escapeMessageText(value as string)), marker, []), attribute: marker.attribute }, owner: element, nodes: new Map() };
}

/**
 * Builds the message of a `@plural` or a `@select`, in ICU MessageFormat, and adds it to the list: a node of another
 * extension holds none.
 *
 * @param node - The node of an extension.
 * @param sites - The messages found so far.
 */
function collectBlockSite(node: ExtensionNode, sites: MessageSite[]): void {
  if (node.extension !== I18N_EXTENSION_NAME) {
    return;
  }

  const [selector] = node.parameters;
  const builder = new MessageBuilder();
  // The selector is the first placeholder: a branch writing the same expression shares it, and a translation may write it
  // where the source does not, so it has an interpolation of its own
  const name = builder.nameOf(selector.text, { type: ASTNodeType.Interpolation, expression: selector.expression, span: selector.span });
  const forms = orderBranches(node).map(({ branch, selector: form }) => `${form} {${builder.collect(branch.children)}}`);
  const text = `{${name}, ${node.kind}, ${forms.join(' ')}}`;
  const marker = getBlockMarker(node) ?? { span: { start: node.span.start, end: node.parameters[node.parameters.length - 1].span.end } };
  sites.push({ message: toMessage(node.kind as 'plural' | 'select', text, marker, builder.placeholders), owner: node, nodes: builder.nodes });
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
    id: id ?? digest(meaning === undefined ? text : meaning + MEANING_SEPARATOR + text),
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
   * The text written so far, before its whitespace is tidied.
   */
  public text = '';
  /**
   * The interpolations and the nested elements met so far.
   */
  public readonly placeholders = new Array<I18nPlaceholder>();
  /**
   * The node of each placeholder, by name: the first interpolation naming it, the element.
   */
  public readonly nodes = new Map<string, InterpolationNode | ElementNode>();
  /**
   * The names given to the interpolations, by the key of their expression.
   */
  private readonly _names = new Map<string, string>();
  /**
   * The names the interpolations have.
   */
  private readonly _taken = new Set<string>();
  /**
   * The number of elements met so far.
   */
  private _elements = 0;

  /**
   * Writes the content of a branch of a message of a block, which is a message of its own inside the one of the block:
   * the placeholders and the numbers of the elements go on from the ones before it.
   *
   * @param nodes - The text, the interpolations and the elements of the branch.
   * @returns The text of the branch, tidied.
   */
  public collect(nodes: readonly ASTNode[]): string {
    this.text = '';
    this.addNodes(nodes);
    return tidyMessageText(this.text);
  }

  /**
   * Writes nodes of the content of a message.
   *
   * @param nodes - The text, the interpolations and the elements of the message, as the parser allows no other.
   */
  public addNodes(nodes: readonly ASTNode[]): void {
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      switch (node.type) {
        case ASTNodeType.Text:
          this.text += escapeMessageText(node.value);
          break;

        case ASTNodeType.Interpolation:
          this.text += `{${this.nameOf(node.expression.getText(), node)}}`;
          break;

        case ASTNodeType.Element: {
          const name = String(++this._elements);
          this.nodes.set(name, node);
          const empty = node.children.length === 0;
          this.placeholders.push({ name, kind: 'element', tag: node.tagName, empty });
          if (empty) {
            this.text += `<${name}/>`;
          } else {
            this.text += `<${name}>`;
            this.addNodes(node.children);
            this.text += `</${name}>`;
          }
          break;
        }
      }
    }
  }

  /**
   * Gives the name of the placeholder of an interpolation, listing it when its expression has none yet.
   *
   * @param source - The source of its expression.
   * @param node - The interpolation, which stands for the placeholder in a translation when it is the first to name it.
   * @returns The name.
   */
  public nameOf(source: string, node: InterpolationNode): string {
    const key = getExpressionKey(source);
    let name = this._names.get(key);
    if (name === undefined) {
      const base = getPlaceholderBase(source);
      name = base;
      for (let n = 1; this._taken.has(name); n++) {
        name = `${base}_${n}`;
      }

      this._taken.add(name);
      this._names.set(key, name);
      this.nodes.set(name, node);
      this.placeholders.push({ name, kind: 'interpolation', expression: source });
    }

    return name;
  }
}
