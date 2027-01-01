import { membersOf } from '@xaendar/internals/dom';
import { MATHML_NS, SVG_NS, XLINK_NS, XML_NS } from '../../costants';
import { isBeingAdopted } from '../hydrating-components/hydrating-components.util';
import { HYDRATION } from '../hydration-flag/hydration-flag.util';
import { staleKeys } from '../stale-keys/stale-keys.util';

/**
 * The enumerated attributes whose keywords include `false` (lowercase), which a boolean writes as `"true"` or `"false"`
 * instead of adding or removing them: `contenteditable="false"`, `draggable="false"`, `spellcheck="false"` and
 * `writingsuggestions="false"` turn the feature off, where removing the attribute would leave the default of the element.
 */
const ENUMERATED_ATTRIBUTES: ReadonlySet<string> = new Set(['contenteditable', 'draggable', 'spellcheck', 'writingsuggestions']);

/**
 * Converts the value of a binding to the text of the attribute it writes, the same wherever the binding is written: in a
 * template, by `@HostAttribute`, and by the server rendering either one.
 * - `null` and `undefined` remove the attribute;
 * - a boolean on an `aria-*` attribute or on an enumerated one whose keywords include `false` (`draggable`,
 *   `spellcheck`, `contenteditable`, `writingsuggestions`) is written as `"true"` or `"false"`: `aria-expanded="false"`
 *   is a state, not the absence of one;
 * - a boolean on any other attribute adds it empty (`true`) or removes it (`false`), as a boolean attribute such as
 *   `disabled` or `hidden` counts by its presence;
 * - any other value is written with `String(value)`.
 *
 * @param name - The name of the attribute.
 * @param value - The value of the binding.
 * @returns The text of the attribute, `null` to remove it.
 */
export function _attributeValue(name: string, value: unknown): string | null {
  switch (value) {
    case null:
    case undefined:
      return null;

    case true:
    case false:
      return writesBoolean(name) ? String(value) : value ? '' : null;

    default:
      return String(value);
  }
}

/**
 * Writes an attribute of an element from the value of a binding (see {@link _attributeValue}), only when it differs from
 * the one the element holds, as an element adopted from the HTML of the server does. `class` and `style` are written key
 * by key instead (see `_RenderStyling` and `HostStylingRun`).
 *
 * @param element - The element.
 * @param name - The name of the attribute.
 * @param value - The value of the binding.
 */
export function writeAttribute(element: Element, name: string, value: unknown): void {
  writeAttributeText(element, name, _attributeValue(name, value));
}

/**
 * Writes the text of an attribute, or removes the attribute, only when the element does not hold it already.
 *
 * `muted` mutes a `<video>` or an `<audio>` being created, which no parent holds yet, through its property: HTML reads the
 * attribute once, as the element is created, which the browser does only from its parser, so that a video created here
 * would play its sound, or, with `autoplay`, not start at all. From then on only the attribute is written, as
 * `setAttribute` does: the sound is changed by the property, in the code.
 *
 * The `open` of a `<details>` or of a `<dialog>` adopted from the HTML of the server is left as it is while the page
 * hydrates: the browser writes it as the user opens and closes them, which the user may have done before the scripts
 * loaded. As the value of a field, it is written from the next change on.
 *
 * @param element - The element.
 * @param name - The name of the attribute, as the template writes it.
 * @param text - The text, `null` to remove the attribute.
 */
export function writeAttributeText(element: Element, name: string, text: string | null): void {
  if (HYDRATION && text !== null) {
    staleKeys.get(element)?.delete(name);
  }

  const members = membersOf(element);
  if (members.getAttribute(name) === text || (HYDRATION && name === 'open' && (members.localName === 'details' || members.localName === 'dialog') && isBeingAdopted(element))) {
    return;
  }

  text === null ? members.removeAttribute(name) : setAttributeText(members, name, text);
  if (name === 'muted' && text !== null && !members.parentNode && (members.localName === 'video' || members.localName === 'audio')) {
    (element as HTMLMediaElement).muted = true;
  }
}

/**
 * Sets the text of an attribute: in its namespace for `xlink:` and `xml:` on an element of an `<svg>` or of a `<math>`
 * (`xlink:href`, `xml:lang`), where the HTML parser puts them, as in the HTML of the server; `setAttribute` would create
 * an attribute without namespace, which SVG ignores (`<use xlink:href>` would draw nothing). The others, and an attribute
 * the element already holds, which keeps its namespace, are set with `setAttribute`. `getAttribute` and `removeAttribute`
 * find them by their qualified name.
 *
 * @param element - The element, or the view of its members (see `membersOf`).
 * @param name - The name of the attribute, as the template writes it.
 * @param text - The text.
 */
function setAttributeText(element: Element, name: string, text: string): void {
  const namespace = element.namespaceURI === SVG_NS || element.namespaceURI === MATHML_NS ? attributeNamespace(name) : null;
  namespace ? element.setAttributeNS(namespace, name, text) : element.setAttribute(name, text);
}

/**
 * Gives the namespace an attribute of a foreign element is in, by its prefix.
 *
 * @param name - The name of the attribute.
 * @returns The XLink or the XML namespace, `null` for an attribute without one of their prefixes.
 */
function attributeNamespace(name: string): string | null {
  return name.startsWith('xlink:') ? XLINK_NS : name.startsWith('xml:') ? XML_NS : null;
}

/**
 * Tells whether an attribute writes a boolean as its text: an `aria-*` attribute, or an enumerated one whose keywords
 * include `false`. The name is compared in lowercase, as HTML compares the names of the attributes.
 *
 * @param name - The name of the attribute.
 * @returns `true` when a boolean is written as `"true"` or `"false"`.
 */
function writesBoolean(name: string): boolean {
  const lowerCase = name.toLowerCase();
  return lowerCase.startsWith('aria-') || ENUMERATED_ATTRIBUTES.has(lowerCase);
}
