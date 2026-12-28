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
 * Lets the document name an element (see {@link sheet}): adopts the stylesheet, and exports the part of the shared
 * elements from every shadow root around it, keeping the parts its host exports already. The export stays once the
 * element is gone: it is the same for all of them, and selects nothing else.
 *
 * @param element - The element, in the document.
 */
export function exposeSharedElement(element: Element): void {
  const { ownerDocument } = element;
  sheet ??= createSheet();
  // Read again each time: the application may replace the stylesheets of the document
  if (!ownerDocument.adoptedStyleSheets.includes(sheet)) {
    ownerDocument.adoptedStyleSheets = ownerDocument.adoptedStyleSheets.concat(sheet);
  }

  let root = element.getRootNode();
  while (root instanceof ShadowRoot) {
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
  element.style.removeProperty(NAME_PROPERTY);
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
