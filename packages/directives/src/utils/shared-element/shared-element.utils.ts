import { inlineStyleOf, membersOf } from '@xaendar/internals/dom';

/**
 * The part of the elements `@@sharedElement` names, which the stylesheet of the document selects through the shadow
 * roots, and their class in a view transition (`::view-transition-group(*.xd-shared-element)`).
 */
export const SHARED_PART = 'xd-shared-element';

/**
 * The custom property holding the name of a shared element.
 */
const NAME_PROPERTY = `--${SHARED_PART}`;

/**
 * The stylesheet naming the shared elements of a document for its view transitions, created once.
 *
 * N.B. Deliberate: the browsers ignore a `view-transition-name` a shadow root declares, in a stylesheet or in a `style`,
 * since names belong to the tree declaring them and a transition reads the ones of the document. So one rule of the
 * document names every shared element, reached through its part, with the name the element gives in a custom property:
 * the name `var()` gives belongs to the document. Do not write `view-transition-name` on the element, nor a rule per
 * name.
 */
let sheet: CSSStyleSheet | undefined;

/**
 * Writes the declaration giving an element its shared name, for its `style`.
 *
 * @param name - The name, any text or number.
 * @returns The declaration, `undefined` without a name.
 */
export function toSharedStyle(name: string | number | null | undefined): string | undefined {
  return hasSharedName(name) ? `${NAME_PROPERTY}: ${toIdentifier(String(name))}` : undefined;
}

/**
 * Tells whether a value names an element: `null`, `undefined` and an empty text do not.
 *
 * @param name - The value.
 * @returns `true` for a name.
 */
export function hasSharedName(name: string | number | null | undefined): name is string | number {
  return name !== null && name !== undefined && name !== '';
}

/**
 * Lets the document name an element (see {@link sheet}): adopts the stylesheet, in the document and in every shadow root
 * around the element, and exports the part of the shared elements from those shadow roots, keeping the parts its host
 * exports already. The stylesheet and the export stay once the element is gone: they are the same for all of them, and
 * select nothing else.
 *
 * @param element - The element, in the document.
 */
export function exposeSharedElement(element: Element): void {
  const members = membersOf(element);
  adoptSheet(members.ownerDocument);
  let root = members.getRootNode();
  while (root instanceof ShadowRoot) {
    // For Firefox alone, which does not take for a transition the name the document gives through more than one shadow
    // root, though the computed style has it. The others read the one of the document
    adoptSheet(root);
    const { host } = root;
    root = host.getRootNode();
    // The host in the document exports nothing: ::part() reaches its shadow root
    if (root instanceof ShadowRoot) {
      exportSharedPart(host);
    }
  }
}

/**
 * Takes its shared name from an element whose directive stops: one that stays, or leaves with an animation, would hold
 * the name of the element taking its place, and the browser skips a transition finding a name twice.
 *
 * @param element - The element.
 */
export function forgetSharedName(element: HTMLElement): void {
  inlineStyleOf(element).removeProperty(NAME_PROPERTY);
}

/**
 * Adds the stylesheet of the shared elements to the ones a document or a shadow root adopts, read again each time: the
 * application may replace them.
 *
 * @param root - The document or the shadow root.
 */
function adoptSheet(root: DocumentOrShadowRoot): void {
  sheet ??= createSheet();
  if (!root.adoptedStyleSheets.includes(sheet)) {
    root.adoptedStyleSheets = root.adoptedStyleSheets.concat(sheet);
  }
}

/**
 * Creates the stylesheet of the shared elements.
 *
 * @returns The stylesheet.
 */
function createSheet(): CSSStyleSheet {
  const created = new CSSStyleSheet();
  // An element out of any shadow root is no part of a host: its attribute selects it
  created.replaceSync(`::part(${SHARED_PART}), [part~="${SHARED_PART}"] { view-transition-name: var(${NAME_PROPERTY}, none); view-transition-class: ${SHARED_PART}; }`);
  return created;
}

/**
 * Adds the part of the shared elements to the ones the shadow root of an element exports.
 *
 * @param host - The host of the shadow root.
 */
function exportSharedPart(host: Element): void {
  const exported = host.getAttribute('exportparts');
  if (!exported) {
    host.setAttribute('exportparts', SHARED_PART);
  } else if (!exported.split(',').some(part => part.trim() === SHARED_PART)) {
    host.setAttribute('exportparts', `${exported}, ${SHARED_PART}`);
  }
}

/**
 * Writes a text as a CSS identifier, as `CSS.escape` does, which the server does not have.
 *
 * @param text - The text, not empty.
 * @returns The identifier.
 */
function toIdentifier(text: string): string {
  return text.replace(/^-?\d|^-$|[^\w\u0080-\uffff-]/g, match => match === '-'
    ? '\\-'
    : `${match.slice(0, -1)}\\${match.charCodeAt(match.length - 1).toString(16)} `);
}
