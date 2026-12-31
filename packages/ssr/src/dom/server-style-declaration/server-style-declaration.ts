import { parseStyleDeclarations, readStyleValue, stylePriority, styleValue, toCssPropertyName } from '@xaendar/internals';
import { ServerAttributeModel } from '../server-attribute-model/server-attribute-model';
import type { AttributeOwner } from '../types/attribute-owner.type';

/**
 * A name a style declaration gives a CSS property in camelCase (`backgroundColor`, `webkitTransform`, `cssFloat`):
 * letters only, starting lowercase, or `Webkit`, `Moz`.
 */
const CAMEL_CASE_PROPERTY = /^(?:[a-z][a-zA-Z]*|Webkit[A-Z][a-zA-Z]*|Moz[A-Z][a-zA-Z]*)$/;

/**
 * Reads and writes the properties of an inline style by their camelCase names, the ones its class does not declare: a
 * directive writing `element.style.display = 'none'` on the server writes it into the `style` attribute, as in a
 * browser.
 *
 * N.B. Deliberate: the handler of the last prototype of the inline styles (see {@link ServerStyleDeclaration}), which
 * the engine reaches only for a name neither the style nor its classes hold. A `Proxy` around each style would run for
 * every member the runtime and the class itself read and write, a third of the time of a page binding many styles.
 */
const CAMEL_CASE_PROPERTIES: ProxyHandler<object> = {
  get(target, key, receiver: ServerStyleDeclaration) {
    const name = propertyNameOf(target, key, receiver);
    return name === undefined ? Reflect.get(target, key, receiver) : receiver.getPropertyValue(name);
  },
  set(target, key, value, receiver: ServerStyleDeclaration) {
    const name = propertyNameOf(target, key, receiver);
    if (name === undefined) {
      return Reflect.set(target, key, value, receiver);
    }

    // As in a browser, an empty value or null removes the property
    value === null || value === '' ? receiver.removeProperty(name) : receiver.setProperty(name, String(value));
    return true;
  }
};

/**
 * Gives the CSS property a key read or written on an inline style is the camelCase name of, as a declaration writes it
 * (`backgroundColor` → `background-color`, `webkitTransform` → `-webkit-transform`, `cssFloat` → `float`).
 *
 * @param target - The object holding the members of every object, after the classes among the prototypes of the style.
 * @param key - The key, which the classes do not declare.
 * @param receiver - What the key is read or written on: an inline style, or another model of an attribute.
 * @returns The name of the property, `undefined` when the key is not one of an inline style.
 */
function propertyNameOf(target: object, key: string | symbol, receiver: unknown): string | undefined {
  if (typeof key !== 'string' || !(receiver instanceof ServerStyleDeclaration) || key in target || !CAMEL_CASE_PROPERTY.test(key)) {
    return undefined;
  }

  return toCssPropertyName(key);
}

/**
 * The inline style of an element of the server DOM: the members of `CSSStyleDeclaration` the runtime uses, which read and
 * write the `style` attribute as a browser serializes it, the declarations in order, each one `name: value;`, followed by
 * `!important` for a property set with that priority, separated by a space. The attribute is read as the runtime parses
 * a `style` string (see `parseStyleDeclarations`), so a `;` inside a block, a string or a URL stays in its value, each
 * property once (the one the browser applies: a fallback written before it is not kept), and written once it is read
 * (see `ServerAttributeModel`). Its properties are read and written by their camelCase names too
 * (`style.backgroundColor = 'red'`), as in a browser (see {@link CAMEL_CASE_PROPERTIES}).
 */
export class ServerStyleDeclaration extends ServerAttributeModel<Map<string, string>> {
  static {
    Object.setPrototypeOf(ServerAttributeModel.prototype, new Proxy({}, CAMEL_CASE_PROPERTIES));
  }

  /**
   * The number of the declarations.
   *
   * @returns The number of the properties the attribute declares.
   */
  public get length(): number {
    return this._read().size;
  }

  /**
   * The text of the declarations: the `style` attribute.
   *
   * @returns The text, an empty string when the element has no `style` attribute.
   */
  public get cssText(): string {
    this._flush();
    return this._owner.getAttribute('style') ?? '';
  }

  /**
   * Writes the text of the declarations as it is into the `style` attribute, as the runtime writes the whole style of an
   * element: its static text, or the declarations it joins, without the values it sets alone (see `setProperty`).
   *
   * @param text - The text.
   */
  public set cssText(text: string) {
    this._drop();
    this._owner.setAttribute('style', text);
  }

  /**
   * Creates the inline style of an element.
   *
   * @param owner - The element owning the `style` attribute.
   */
  constructor(owner: AttributeOwner) {
    super(owner, 'style');
  }

  /**
   * Reads the value of a property.
   *
   * @param property - The name of the property.
   * @returns The value, without its priority, an empty string when the attribute does not declare it.
   */
  public getPropertyValue(property: string): string {
    const value = this._read().get(property);
    return value === undefined ? '' : styleValue(value);
  }

  /**
   * Reads the priority of a property.
   *
   * @param property - The name of the property.
   * @returns `'important'` for a property declared with `!important`, an empty string otherwise.
   */
  public getPropertyPriority(property: string): string {
    const value = this._read().get(property);
    return value === undefined ? '' : stylePriority(value);
  }

  /**
   * Sets a property, keeping its place when the attribute declares it already, or removes it for an empty value.
   *
   * N.B. A value that would not stay a single declaration of the attribute (`red; position: fixed`, `red;`, `red(`,
   * `red /*`, `red\`) is ignored, as a browser's `setProperty` rejects it, and so is one holding its priority
   * (`red !important`): a value bound to a single key may come from a user, and joined into the text of the attribute
   * it would end its declaration and add others, which the browser then adopts as they are, since hydration does not
   * write a value already present. Do not write such a value into the attribute. A value is kept as the browser reads
   * it, without its comments (see `readStyleValue`).
   *
   * @param property - The name of the property.
   * @param value - The value.
   * @param priority - `'important'` to declare it with `!important`.
   */
  public setProperty(property: string, value: string, priority = ''): void {
    if (!value) {
      this.removeProperty(property);
      return;
    }

    // As the attribute names it: CSS compares the names of the properties that are not custom in lower case
    const read = readStyleValue(property.startsWith('--') ? property : property.toLowerCase(), value);
    if (read !== undefined && !stylePriority(read)) {
      this._change().set(property, priority === 'important' ? `${read} !important` : read);
    }
  }

  /**
   * Removes a property.
   *
   * @param property - The name of the property.
   * @returns The value it had, without its priority, an empty string when the attribute did not declare it.
   */
  public removeProperty(property: string): string {
    const value = this._read().get(property);
    if (value === undefined) {
      return '';
    }

    this._change().delete(property);
    return styleValue(value);
  }

  /**
   * Reads the declarations of the text of the `style` attribute.
   *
   * @param text - The text.
   * @returns The value of each property, with ` !important` for its priority.
   */
  protected _parse(text: string): Map<string, string> {
    const declarations = new Map<string, string>();
    const parsed = parseStyleDeclarations(text);
    if (parsed?.length) {
      for (let i = 0; i < parsed.length; i += 2) {
        declarations.set(parsed[i], parsed[i + 1]);
      }
    }

    return declarations;
  }

  /**
   * Writes the declarations as the text of the `style` attribute.
   *
   * @param declarations - The value of each property, with ` !important` for its priority.
   * @returns The text.
   */
  protected _serialize(declarations: Map<string, string>): string {
    const parts = new Array<string>();
    for (const [property, value] of declarations) {
      parts.push(`${property}: ${value};`);
    }

    return parts.join(' ');
  }
}
