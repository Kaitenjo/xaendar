import type { ElementAttributes } from '../types/element-attributes.type';

/**
 * The properties of ARIA a browser reflects into the attribute of their name (`ariaLabel` → `aria-label`), without their
 * prefix. The internals of an element have them too.
 */
export const ARIA_PROPERTIES = ['Atomic', 'AutoComplete', 'BrailleLabel', 'BrailleRoleDescription', 'Busy', 'Checked', 'ColCount', 'ColIndex', 'ColIndexText', 'ColSpan', 'Current', 'Description', 'Disabled', 'Expanded', 'HasPopup', 'Hidden', 'Invalid', 'KeyShortcuts', 'Label', 'Level', 'Live', 'Modal', 'MultiLine', 'MultiSelectable', 'Orientation', 'Placeholder', 'PosInSet', 'Pressed', 'ReadOnly', 'Relevant', 'Required', 'RoleDescription', 'RowCount', 'RowIndex', 'RowIndexText', 'RowSpan', 'Selected', 'SetSize', 'Sort', 'ValueMax', 'ValueMin', 'ValueNow', 'ValueText'];

/**
 * The properties of every HTML element holding the text of an attribute, which has their name in lowercase, with their
 * value without it. `ServerElement` declares the ones the code of the server uses itself (`id`, `title`…).
 */
const TEXT_PROPERTIES = { accessKey: '', autocapitalize: '', contentEditable: 'inherit', enterKeyHint: '', inputMode: '' };

/**
 * The properties of every HTML element telling whether it has an attribute, by their names, the ones of the attributes.
 */
const BOOLEAN_PROPERTIES = ['autofocus', 'inert'];

/**
 * The properties of every HTML element that are `true` or `false`, written as a text: the text of each value, and the one
 * the element has without the attribute.
 */
const KEYWORD_PROPERTIES = { draggable: ['true', 'false', false], spellcheck: ['true', 'false', true], translate: ['yes', 'no', true] } as const;

/**
 * The elements the keyboard reaches without a `tabindex`.
 */
const FOCUSABLE_TAGS = ['a', 'area', 'button', 'iframe', 'input', 'select', 'summary', 'textarea'];

/**
 * The methods of an element that need the tree of the page, or its layout, which the server never builds: every browser has
 * them, so no code asks whether they are there before calling them.
 */
const BROWSER_METHODS = ['after', 'animate', 'append', 'appendChild', 'before', 'blur', 'click', 'cloneNode', 'closest', 'compareDocumentPosition', 'contains', 'focus', 'getBoundingClientRect', 'getClientRects', 'getElementsByClassName', 'getElementsByTagName', 'getRootNode', 'hasChildNodes', 'insertAdjacentElement', 'insertAdjacentHTML', 'insertAdjacentText', 'insertBefore', 'matches', 'prepend', 'querySelector', 'querySelectorAll', 'remove', 'removeChild', 'replaceChild', 'replaceChildren', 'replaceWith', 'scroll', 'scrollBy', 'scrollIntoView', 'scrollTo'];

/**
 * An element of the server DOM, as the members defined here use it.
 */
type ReflectingElement = ElementAttributes & {
  /**
   * The tag name of the element.
   */
  readonly localName: string;
};

/**
 * Defines on the prototype of the elements of the server DOM the properties a browser reflects into the attributes of every
 * HTML element, so that what the code of a directive or of a component writes with them is in the HTML of the page, and
 * the methods the server cannot offer, whose call tells what to do instead of failing as a method that does not exist.
 * They are of every element: the properties of a tag alone (`disabled`, `value`) are not among them.
 *
 * @param prototype - The prototype.
 */
export function defineReflectedProperties(prototype: ReflectingElement): void {
  for (const [property, initial] of Object.entries(TEXT_PROPERTIES)) {
    const attribute = property.toLowerCase();
    reflect(prototype, property, element => element.getAttribute(attribute) ?? initial, (element, value) => element.setAttribute(attribute, String(value)));
  }

  for (const attribute of BOOLEAN_PROPERTIES) {
    reflect(prototype, attribute, element => element.getAttribute(attribute) !== null, (element, value) => writeNullable(element, attribute, value ? '' : null));
  }

  for (const [attribute, [on, off, initial]] of Object.entries(KEYWORD_PROPERTIES)) {
    reflect(prototype, attribute, element => {
      const value = element.getAttribute(attribute);
      return value === on || value !== off && initial;
    }, (element, value) => element.setAttribute(attribute, value ? on : off));
  }

  reflectNullable(prototype, 'role', 'role');
  reflectNullable(prototype, 'popover', 'popover');
  for (const name of ARIA_PROPERTIES) {
    reflectNullable(prototype, `aria${name}`, `aria-${name.toLowerCase()}`);
  }

  reflect(prototype, 'tabIndex', element => {
    const value = Number.parseInt(element.getAttribute('tabindex') ?? '', 10);
    return Number.isNaN(value) ? FOCUSABLE_TAGS.includes(element.localName) ? 0 : -1 : value;
  }, (element, value) => element.setAttribute('tabindex', `${Math.trunc(Number(value)) || 0}`));

  for (const method of BROWSER_METHODS) {
    Object.defineProperty(prototype, method, {
      configurable: true,
      writable: true,
      value(this: ReflectingElement) {
        throw new Error(`${method}() needs the tree of the page, which the server does not build (called on <${this.localName}>): call it in an effect or in a listener, which run in the browser only. What the element shows before the scripts is written with its attributes, classList, style, dataset and textContent.`);
      }
    });
  }
}

/**
 * Defines a property reading and writing the attributes of an element.
 *
 * @param prototype - The prototype of the elements.
 * @param property - The name of the property.
 * @param read - Reads the property of an element.
 * @param write - Writes the property of an element.
 */
function reflect(prototype: ReflectingElement, property: string, read: (element: ReflectingElement) => unknown, write: (element: ReflectingElement, value: unknown) => void): void {
  Object.defineProperty(prototype, property, {
    configurable: true,
    get(this: ReflectingElement) {
      return read(this);
    },
    set(this: ReflectingElement, value: unknown) {
      write(this, value);
    }
  });
}

/**
 * Defines a property holding the text of an attribute, `null` without it, which `null` and `undefined` remove.
 *
 * @param prototype - The prototype of the elements.
 * @param property - The name of the property.
 * @param attribute - The attribute.
 */
function reflectNullable(prototype: ReflectingElement, property: string, attribute: string): void {
  reflect(prototype, property, element => element.getAttribute(attribute), (element, value) => writeNullable(element, attribute, value));
}

/**
 * Writes an attribute, or removes it.
 *
 * @param element - The element.
 * @param attribute - The attribute.
 * @param value - The value, `null` or `undefined` to remove it.
 */
function writeNullable(element: ReflectingElement, attribute: string, value: unknown): void {
  value === null || value === undefined ? element.removeAttribute(attribute) : element.setAttribute(attribute, String(value));
}
