import { escapeRawText, escapeText, isRawTextElement } from '@xaendar/internals';
import { defineReflectedProperties } from '../reflected-properties/reflected-properties.util';
import type { ServerAttributeModel } from '../server-attribute-model/server-attribute-model';
import { createServerDataset } from '../server-dataset/server-dataset';
import { ServerStyleDeclaration } from '../server-style-declaration/server-style-declaration';
import { ServerTokenList } from '../server-token-list/server-token-list';
import type { ServerParentNode } from '../types/server-parent-node.type';

/**
 * The characters a name of an attribute cannot hold, as `Element.setAttribute` checks it (a valid attribute local name
 * of the DOM standard): the ASCII white spaces, `NULL`, `/`, `=` and `>`, which would end the name in the start tag.
 */
const INVALID_ATTRIBUTE_NAME_CHARACTER = /[\t\n\f\r \0/=>]/;

/**
 * The prefix the HTML writes the attributes of each namespace with, the ones its parser gives a namespace to.
 */
const NAMESPACE_PREFIXES: Readonly<Record<string, string | undefined>> = {
  'http://www.w3.org/1999/xlink': 'xlink',
  'http://www.w3.org/XML/1998/namespace': 'xml'
};

/**
 * Gives the name the HTML writes an attribute of a namespace with, whatever the prefix the code gives it.
 *
 * @param namespace - The namespace, `null` for none.
 * @param name - The name of the attribute, with its prefix or without.
 * @returns The name.
 */
function toHtmlName(namespace: string | null, name: string): string {
  const prefix = namespace === null ? undefined : NAMESPACE_PREFIXES[namespace];
  return prefix === undefined ? name : `${prefix}:${name.slice(name.indexOf(':') + 1)}`;
}

/**
 * An element of the server DOM: the attributes of an element, in the order they are written, its classes, its inline
 * style, and the content a custom directive assigns to its `innerHTML` or to its `textContent`. What the runtime writes
 * the bindings and the directives of an element into, before writing its start tag. Its events are never listened to.
 *
 * The properties a browser reflects into the attributes of every HTML element are here too, some declared by the class, the
 * others defined on its prototype (see {@link defineReflectedProperties}), with the methods that need the tree of the page,
 * which tell that the server has none.
 *
 * It is constructed without arguments, as the constructor of `Element`, and its tag name is assigned right afterwards,
 * as `document.createElement` does in a browser.
 */
export class ServerElement {
  /**
   * The content a custom directive assigns to the element, written right after its start tag as it is, without
   * escaping: `undefined` while nothing assigns it.
   */
  public innerHTML?: string;
  /**
   * The tag name of the element, assigned by the code creating it right after constructing it.
   */
  public localName!: string;
  /**
   * The node the element is written into, for the code reading the tree of the server DOM as it reads the one of a
   * browser, such as a dependency injection looking up the providers of its ancestors: the document of the page for its
   * root, the shadow root of the component rendering it, or the component whose light DOM holds it. Assigned to the
   * components only, before their `onInit` (see `_renderComponent`): `null` for the other elements, which the server
   * writes without keeping them, and for a component constructed out of a page.
   */
  public parentNode: ServerParentNode | null = null;
  /**
   * The attributes of the element, by name, in the order they are written.
   */
  private readonly _attributes = new Map<string, string>();
  /**
   * The classes of the element (see {@link classList}), created when they are first read.
   */
  private _classList?: ServerTokenList;
  /**
   * The inline style of the element (see {@link style}), created when it is first read.
   */
  private _style?: ServerStyleDeclaration;
  /**
   * The parts of the element (see {@link part}), created when they are first read.
   */
  private _part?: ServerTokenList;
  /**
   * The `data-*` attributes of the element (see {@link dataset}), created when they are first read.
   */
  private _dataset?: Record<string, string | undefined>;
  /**
   * The text assigned to the element (see {@link textContent}).
   */
  private _text?: string;

  static {
    defineReflectedProperties(this.prototype);
  }

  /**
   * The classes of the element, held by its `class` attribute.
   *
   * @returns The classes.
   */
  public get classList(): ServerTokenList {
    return this._classList ??= new ServerTokenList(this, 'class');
  }

  /**
   * Writes the `class` attribute, as a browser does for a text assigned to the `classList`.
   *
   * @param value - The value.
   */
  public set classList(value: string) {
    this.setAttribute('class', value);
  }

  /**
   * The inline style of the element, held by its `style` attribute.
   *
   * @returns The inline style.
   */
  public get style(): ServerStyleDeclaration {
    return this._style ??= new ServerStyleDeclaration(this);
  }

  /**
   * Writes the `style` attribute, as a browser does for a text assigned to the `style`.
   *
   * @param value - The declarations.
   */
  public set style(value: string) {
    this.setAttribute('style', value);
  }

  /**
   * The parts of the element the stylesheets around its shadow root reach (`::part()`), held by its `part` attribute.
   *
   * @returns The parts.
   */
  public get part(): ServerTokenList {
    return this._part ??= new ServerTokenList(this, 'part');
  }

  /**
   * Writes the `part` attribute.
   *
   * @param value - The value.
   */
  public set part(value: string) {
    this.setAttribute('part', value);
  }

  /**
   * The `data-*` attributes of the element, by their camelCase names.
   *
   * @returns The attributes.
   */
  public get dataset(): Record<string, string | undefined> {
    return this._dataset ??= createServerDataset(this);
  }

  /**
   * The text assigned to the element: the server does not build the content its template gives it.
   *
   * @returns The text, an empty string when none was assigned.
   */
  public get textContent(): string {
    return this._text ?? '';
  }

  /**
   * Writes a text as the content of the element, escaped, in place of the one assigned to `innerHTML`.
   *
   * @param value - The text, `null` for none.
   */
  public set textContent(value: string | null) {
    this._text = String(value ?? '');
    this.innerHTML = isRawTextElement(this.localName) ? escapeRawText(this._text, this.localName) : escapeText(this._text);
  }

  /**
   * The text assigned to the element, as {@link textContent}: the server computes no layout.
   *
   * @returns The text, an empty string when none was assigned.
   */
  public get innerText(): string {
    return this.textContent;
  }

  /**
   * Writes a text as the content of the element, as {@link textContent}, each line after a `<br>`, as a browser does,
   * but in an element whose content is not markup.
   *
   * @param value - The text, `null` for none.
   */
  public set innerText(value: string | null) {
    this.textContent = value;
    if (!isRawTextElement(this.localName)) {
      this.innerHTML = this.innerHTML!.replace(/\r\n?|\n/g, '<br>');
    }
  }

  /**
   * The `id` attribute, as the property of a browser reflects it: code writing `element.id` writes the attribute.
   *
   * @returns The value, an empty string without the attribute.
   */
  public get id(): string {
    return this.getAttribute('id') ?? '';
  }

  /**
   * Writes the `id` attribute.
   *
   * @param value - The value.
   */
  public set id(value: string) {
    this.setAttribute('id', value);
  }

  /**
   * The `class` attribute, as the property of a browser reflects it.
   *
   * @returns The value, an empty string without the attribute.
   */
  public get className(): string {
    return this.getAttribute('class') ?? '';
  }

  /**
   * Writes the `class` attribute.
   *
   * @param value - The value.
   */
  public set className(value: string) {
    this.setAttribute('class', value);
  }

  /**
   * The `title` attribute, as the property of a browser reflects it.
   *
   * @returns The value, an empty string without the attribute.
   */
  public get title(): string {
    return this.getAttribute('title') ?? '';
  }

  /**
   * Writes the `title` attribute.
   *
   * @param value - The value.
   */
  public set title(value: string) {
    this.setAttribute('title', value);
  }

  /**
   * The `lang` attribute, as the property of a browser reflects it.
   *
   * @returns The value, an empty string without the attribute.
   */
  public get lang(): string {
    return this.getAttribute('lang') ?? '';
  }

  /**
   * Writes the `lang` attribute.
   *
   * @param value - The value.
   */
  public set lang(value: string) {
    this.setAttribute('lang', value);
  }

  /**
   * The `dir` attribute, as the property of a browser reflects it.
   *
   * @returns The value, an empty string without the attribute.
   */
  public get dir(): string {
    return this.getAttribute('dir') ?? '';
  }

  /**
   * Writes the `dir` attribute.
   *
   * @param value - The value.
   */
  public set dir(value: string) {
    this.setAttribute('dir', value);
  }

  /**
   * The `slot` attribute, as the property of a browser reflects it.
   *
   * @returns The value, an empty string without the attribute.
   */
  public get slot(): string {
    return this.getAttribute('slot') ?? '';
  }

  /**
   * Writes the `slot` attribute.
   *
   * @param value - The value.
   */
  public set slot(value: string) {
    this.setAttribute('slot', value);
  }

  /**
   * Whether the element has the `hidden` attribute, as the property of a browser reflects it.
   *
   * @returns `true` with the attribute, `'until-found'` with that value.
   */
  public get hidden(): boolean | 'until-found' {
    const value = this.getAttribute('hidden');
    return value === 'until-found' ? value : value !== null;
  }

  /**
   * Writes the `hidden` attribute, empty or `until-found`, or removes it.
   *
   * @param value - Whether the element is hidden, `'until-found'` for one a search in the page shows.
   */
  public set hidden(value: boolean | 'until-found') {
    value ? this.setAttribute('hidden', value === 'until-found' ? value : '') : this.removeAttribute('hidden');
  }

  /**
   * The tag name of the element, uppercase like the one of an element of the HTML namespace.
   *
   * @returns The tag name.
   */
  public get tagName(): string {
    return this.localName.toUpperCase();
  }

  /**
   * The type of the node, the one of an element, as `Node.nodeType` in a browser.
   *
   * @returns `1`.
   */
  public get nodeType(): 1 {
    return 1;
  }

  /**
   * Whether the element is in the tree of a page, as `Node.isConnected` tells in a browser: its parents, from a shadow
   * root to its host, reach the document of the page. A component the server is constructing has no parent yet (see
   * `parentNode`): the code of its constructor and of its field initializers finds it not connected, as in a browser
   * creating it with `document.createElement`.
   *
   * @returns `true` when it is in the tree of a page.
   */
  public get isConnected(): boolean {
    for (let node: ServerParentNode | null = this.parentNode; node; node = node.nodeType === 11 ? node.host : node.parentNode) {
      if (node.nodeType === 9) {
        return true;
      }
    }

    return false;
  }

  /**
   * Reads an attribute.
   *
   * @param name - The name of the attribute.
   * @returns The value, `null` when the element does not have the attribute.
   */
  public getAttribute(name: string): string | null {
    this._modelOf(name)?._flush();
    return this._attributes.get(name) ?? null;
  }

  /**
   * Lists the attributes of the element.
   *
   * @returns The names, in the order the attributes are written.
   */
  public getAttributeNames(): string[] {
    return Array.from(this._attributes.keys());
  }

  /**
   * Tells whether the element has attributes.
   *
   * @returns `true` when it has at least one.
   */
  public hasAttributes(): boolean {
    return this._attributes.size > 0;
  }

  /**
   * Tells whether the element has an attribute.
   *
   * @param name - The name of the attribute.
   * @returns `true` when the element has it.
   */
  public hasAttribute(name: string): boolean {
    return this._attributes.has(name);
  }

  /**
   * Writes an attribute, converting its value to a string: a new attribute follows the others, an existing one keeps
   * its place.
   *
   * N.B. The name is checked as the browser checks it, since the start tag writes it as it is: a name built from the data
   * of the application (`data-${key}`) holding a space would add attributes of its own to the HTML of the page
   * (`x onmouseover=…`), where the browser throws. Do not remove the check.
   *
   * @param name - The name of the attribute.
   * @param value - The value.
   * @throws A `DOMException` `InvalidCharacterError` for a name the browser rejects: empty, or holding a white space,
   *   `NULL`, `/`, `=` or `>`.
   */
  public setAttribute(name: string, value: string): void {
    if (!name || INVALID_ATTRIBUTE_NAME_CHARACTER.test(name)) {
      throw new DOMException(`"${name}" is not a valid attribute name.`, 'InvalidCharacterError');
    }

    this._modelOf(name)?._drop();
    this._attributes.set(name, String(value));
  }

  /**
   * Reads an attribute of a namespace (see {@link setAttributeNS}).
   *
   * @param namespace - The namespace, `null` for none.
   * @param localName - The name of the attribute, without prefix.
   * @returns The value, `null` when the element does not have the attribute.
   */
  public getAttributeNS(namespace: string | null, localName: string): string | null {
    return this.getAttribute(toHtmlName(namespace, localName));
  }

  /**
   * Tells whether the element has an attribute of a namespace (see {@link setAttributeNS}).
   *
   * @param namespace - The namespace, `null` for none.
   * @param localName - The name of the attribute, without prefix.
   * @returns `true` when the element has it.
   */
  public hasAttributeNS(namespace: string | null, localName: string): boolean {
    return this.hasAttribute(toHtmlName(namespace, localName));
  }

  /**
   * Removes an attribute of a namespace (see {@link setAttributeNS}).
   *
   * @param namespace - The namespace, `null` for none.
   * @param localName - The name of the attribute, without prefix.
   */
  public removeAttributeNS(namespace: string | null, localName: string): void {
    this.removeAttribute(toHtmlName(namespace, localName));
  }

  /**
   * Writes an attribute of a namespace, such as `xlink:href`: the HTML holds its name alone, from which the parser of the
   * browser finds the namespace.
   *
   * @param namespace - The namespace, `null` for none.
   * @param name - The name of the attribute, with its prefix or without.
   * @param value - The value.
   * @throws As {@link setAttribute}.
   */
  public setAttributeNS(namespace: string | null, name: string, value: string): void {
    this.setAttribute(toHtmlName(namespace, name), value);
  }

  /**
   * Removes an attribute.
   *
   * @param name - The name of the attribute.
   */
  public removeAttribute(name: string): void {
    this._modelOf(name)?._drop();
    this._attributes.delete(name);
  }

  /**
   * Removes an attribute the element has, or writes it empty, as `Element.toggleAttribute` does.
   *
   * @param name - The name of the attribute.
   * @param force - `true` to only write it, `false` to only remove it.
   * @returns Whether the element has the attribute afterwards.
   */
  public toggleAttribute(name: string, force?: boolean): boolean {
    const has = force ?? !this.hasAttribute(name);
    if (has && !this.hasAttribute(name)) {
      this.setAttribute(name, '');
    } else if (!has) {
      this.removeAttribute(name);
    }

    return has;
  }

  /**
   * Gives the model holding an attribute read once, whose changes are written when the attribute is read (see
   * `ServerAttributeModel`): the `classList` for `class`, the `style` for `style`, the `part` for `part`.
   *
   * @param name - The name of the attribute.
   * @returns The model, `undefined` for another attribute, or while nothing read it.
   */
  private _modelOf(name: string): ServerAttributeModel<unknown> | undefined {
    switch (name) {
      case 'style':
        return this._style;
      case 'class':
        return this._classList;
      case 'part':
        return this._part;
      default:
        return undefined;
    }
  }

  /**
   * Does nothing: the server listens to no event.
   */
  public addEventListener(): void {
    // The browser listens to the events, once the element is rendered there
  }

  /**
   * Does nothing: the server listens to no event.
   */
  public removeEventListener(): void {
    // The browser listens to the events, once the element is rendered there
  }

  /**
   * Dispatches nothing: the server listens to no event.
   *
   * @returns `true`, as for an event no listener cancels.
   */
  public dispatchEvent(): boolean {
    return true;
  }
}
