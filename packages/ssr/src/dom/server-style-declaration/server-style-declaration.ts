import { parseStyleDeclarations, stylePriority, styleValue } from '@xaendar/internals';
import { ServerAttributeModel } from '../server-attribute-model/server-attribute-model';
import type { AttributeOwner } from '../types/attribute-owner.type';

/**
 * The inline style of an element of the server DOM: the members of `CSSStyleDeclaration` the runtime uses, which read and
 * write the `style` attribute as a browser serializes it, the declarations in order, each one `name: value;`, followed by
 * `!important` for a property set with that priority, separated by a space. The attribute is read as the runtime parses
 * a `style` string (see `parseStyleDeclarations`), so a `;` inside parentheses or quotes stays in its value, once, and
 * written once it is read (see `ServerAttributeModel`).
 */
export class ServerStyleDeclaration extends ServerAttributeModel<Map<string, string>> {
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
   * N.B. A value that would not stay a single declaration of the attribute (`red; position: fixed`, `red;`, `red(`) is ignored,
   * as a browser's `setProperty` rejects it: a value bound to a single key may come from a user, and joined into the
   * text of the attribute it would end its declaration and add others, which the browser then adopts as they are, since
   * hydration does not write a value already present. Do not write such a value into the attribute.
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

    if (this._isSingleDeclaration(property, value)) {
      this._change().set(property, priority === 'important' ? `${value} !important` : value);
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

  /**
   * Tells whether a value of a property, written into the attribute, is read back as that one declaration, leaving the
   * next one whole: no `;` outside parentheses and quotes ends it, and no parenthesis or quote left open takes in the
   * declarations after it.
   *
   * @param property - The name of the property.
   * @param value - The value.
   * @returns `true` when the attribute would hold the property, with the value, and the declaration after it.
   */
  private _isSingleDeclaration(property: string, value: string): boolean {
    // A declaration of another name follows the value, to find what it leaves open
    const parsed = parseStyleDeclarations(`${property}: ${value}; ${property}-: 0`);
    return parsed?.length === 4 && parsed[1] === value.trim();
  }
}
