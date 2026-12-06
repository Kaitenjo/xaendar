import type { ServerAttributeModel } from '../server-attribute-model/server-attribute-model';
import { ServerStyleDeclaration } from '../server-style-declaration/server-style-declaration';
import { ServerTokenList } from '../server-token-list/server-token-list';
import type { ServerParentNode } from '../types/server-parent-node.type';

/**
 * The characters a name of an attribute cannot hold, as `Element.setAttribute` checks it (a valid attribute local name
 * of the DOM standard): the ASCII white spaces, `NULL`, `/`, `=` and `>`, which would end the name in the start tag.
 */
const INVALID_ATTRIBUTE_NAME_CHARACTER = /[\t\n\f\r \0/=>]/;

/**
 * An element of the server DOM: the attributes of an element, in the order they are written, its classes, its inline
 * style, and the content a custom directive assigns to its `innerHTML`. What the runtime writes the bindings and the
 * directives of an element into, before writing its start tag. Its events are never listened to.
 *
 * It is constructed without arguments, as the constructor of `Element`, and its tag name is assigned right afterwards,
 * as `document.createElement` does in a browser.
 */
export class ServerElement {
  /**
   * The classes of the element, held by its `class` attribute.
   */
  public readonly classList = new ServerTokenList(this, 'class');
  /**
   * The inline style of the element, held by its `style` attribute.
   */
  public readonly style = new ServerStyleDeclaration(this);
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
   * @returns `true` with the attribute.
   */
  public get hidden(): boolean {
    return this.hasAttribute('hidden');
  }

  /**
   * Writes the `hidden` attribute empty, or removes it.
   *
   * @param value - Whether the element is hidden.
   */
  public set hidden(value: boolean) {
    this.toggleAttribute('hidden', !!value);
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
   * `ServerAttributeModel`): the `classList` for `class`, the `style` for `style`.
   *
   * @param name - The name of the attribute.
   * @returns The model, `undefined` for another attribute.
   */
  private _modelOf(name: string): ServerAttributeModel<unknown> | undefined {
    return name === 'style' ? this.style : name === 'class' ? this.classList : undefined;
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
