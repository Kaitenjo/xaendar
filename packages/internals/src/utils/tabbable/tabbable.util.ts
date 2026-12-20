import type { FocusableElement } from '../../types/focusable-element.type';
import type { TabbableOptions } from '../../types/tabbable-options.type';

/**
 * The part of the global `Signal` of `@xaendar/signals` read here (`Signal.subtle.untrack`), typed locally since this
 * package depends on no other: read when called, so this module can be loaded before the signals are.
 */
type SignalGlobal = { Signal: { subtle: { untrack<Value>(fn: () => Value): Value } } };

/**
 * The HTML elements the browser can focus by their nature, or by a `tabindex`.
 */
const FOCUSABLE = 'a[href], area[href], button, input:not([type="hidden"]), select, textarea, summary, iframe, audio[controls], video[controls], [contenteditable]:not([contenteditable="false"]), [tabindex]';

/**
 * The form controls a disabled `<fieldset>` disables (see `isDisabledByFieldset`).
 */
const FORM_CONTROLS = 'button, input, select, textarea';

/**
 * What `checkVisibility` checks besides `display: none` and `content-visibility: hidden`: `visibility: hidden`, which the
 * Tab key skips too, under both the name of the specification and the one Chrome first shipped.
 */
const VISIBILITY_CHECK: CheckVisibilityOptions = { visibilityProperty: true, checkVisibilityCSS: true };

/**
 * The namespace of the `xlink:href` a link of SVG may be written with.
 */
const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';

/**
 * The namespace of the elements of SVG.
 */
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/**
 * The elements of SVG the browser never renders where they are written, nor what they hold: definitions other
 * elements refer to. Neither they nor their descendants take the focus, although `checkVisibility` tells them shown.
 */
const NEVER_RENDERED = new Set(['defs', 'symbol', 'clipPath', 'mask', 'pattern', 'marker', 'linearGradient', 'radialGradient', 'filter']);

/**
 * Collects the elements of a container the Tab key reaches, in the order of the tree the user sees: it goes into the
 * open shadow roots of the components (the `<button>` a component renders) and through their slots, to the elements
 * assigned to them, or to the fallback content of a slot no element is assigned to. A hidden or inert HTML element is
 * left out with all its content, an element not rendered or `visibility: hidden` alone. The elements of SVG and MathML
 * the Tab key reaches count: a link of SVG, an element with a `tabindex`. Of the radios of a group (same `name`, form
 * and tree), only the one the Tab key reaches is listed: the one holding the focus, else the one checked, else the
 * first one (the last one going backward). The order of a positive `tabindex` is not followed.
 *
 * @param container - The element whose descendants are collected, itself excluded.
 * @param options - The element listed tabbable or not, the direction of the Tab key, and whether the elements with
 *   `autofocus` it does not reach are listed.
 * @returns The elements, in order.
 */
export function collectTabbables(container: Element, { including, backward, autofocus = false }: TabbableOptions = {}): FocusableElement[] {
  const tabbables = new Array<FocusableElement>();
  collectTabbablesOf(container.shadowRoot ?? container, tabbables, including, autofocus);
  return keepReachedRadios(tabbables, including, backward);
}

/**
 * Gives the element holding the focus, inside the shadow roots of the components holding it.
 *
 * @param root - The document, or a shadow root, whose active element is read.
 * @returns The innermost element holding the focus, or `null` when none does.
 */
export function deepActiveElement(root: DocumentOrShadowRoot = document): FocusableElement | null {
  let active: FocusableElement | null = null;
  try {
    active = root.activeElement as FocusableElement | null;
    while (active?.shadowRoot?.activeElement) {
      active = active.shadowRoot.activeElement as FocusableElement | null;
    }
  } catch {
    // happy-dom's `activeElement` of a shadow root the focus is not in throws, where the browser gives `null`, when the
    // element holding the focus is in another shadow root: the root given does not hold it, or `active` holds it itself
  }

  return active;
}

/**
 * Adds to a list the elements the Tab key reaches among the children a parent shows: the elements assigned to a slot,
 * else its own children.
 *
 * @param parent - The parent: an element, a shadow root or a slot.
 * @param tabbables - The list the elements are added to.
 * @param including - An element added where it is, tabbable or not.
 * @param autofocus - Whether an element with `autofocus` the browser can focus is added, tabbable or not.
 */
function collectTabbablesOf(parent: Element | ShadowRoot, tabbables: FocusableElement[], including: Element | null | undefined, autofocus: boolean): void {
  const assigned = parent instanceof HTMLSlotElement ? parent.assignedElements({ flatten: true }) : undefined;
  const children = assigned?.length ? assigned : parent.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    // `hidden` and `inert` are attributes of HTML: the browser shows, and focuses, an SVG or MathML element having one
    if (child instanceof HTMLElement && (child.hasAttribute('hidden') || child.hasAttribute('inert'))) {
      continue;
    }

    if (hasFocusMethods(child) && (child === including || isTabbable(child) || (autofocus && child.hasAttribute('autofocus') && isFocusable(child)))) {
      tabbables.push(child);
    }

    collectTabbablesOf(child.shadowRoot ?? child, tabbables, including, autofocus);
  }
}

/**
 * Keeps, of the radios of each group of a list, the one the Tab key reaches: the browser goes over the others, which
 * the arrow keys reach. A group gathers the radios of a tree with the same `name` and the same form; a radio without
 * `name` is a group of its own.
 *
 * @param tabbables - The elements the Tab key reaches, in order.
 * @param including - The element holding the focus, kept when it is a radio of a group.
 * @param backward - Whether the Tab key goes backward, reaching the last radio of a group none is checked in.
 * @returns The elements, without the radios the Tab key goes over.
 */
function keepReachedRadios(tabbables: FocusableElement[], including: Element | null | undefined, backward: boolean | undefined): FocusableElement[] {
  const groups = new Array<HTMLInputElement[]>();
  for (let i = 0; i < tabbables.length; i++) {
    const radio = tabbables[i];
    if (isGroupedRadio(radio)) {
      const group = groups.find(([other]) => other.name === radio.name && other.form === radio.form && other.getRootNode() === radio.getRootNode());
      if (group) {
        group.push(radio);
      } else {
        groups.push([radio]);
      }
    }
  }

  if (!groups.length) {
    return tabbables;
  }

  const reached = new Set(groups.map(group => group.find(radio => radio === including) ?? group.find(radio => radio.checked) ?? group[backward ? group.length - 1 : 0]));
  return tabbables.filter(element => !isGroupedRadio(element) || reached.has(element));
}

/**
 * Tells whether an element is a radio of a group: an `<input type="radio">` with a `name`.
 *
 * @param element - The element.
 * @returns `true` when the element is a radio with a `name`.
 */
function isGroupedRadio(element: Element): element is HTMLInputElement {
  return element instanceof HTMLInputElement && element.type === 'radio' && element.name !== '';
}

/**
 * Tells whether the Tab key reaches an element: one the browser can focus, without a negative `tabindex`.
 *
 * @param element - The element.
 * @returns `true` when the Tab key reaches it.
 */
function isTabbable(element: FocusableElement): boolean {
  // Without an attribute a focusable element is tabbable: `tabIndex` differs between engines for `contenteditable`
  return (!element.hasAttribute('tabindex') || element.tabIndex >= 0) && isFocusable(element);
}

/**
 * Tells whether the browser can focus an element, by the Tab key or by code: focusable by its nature or by a
 * `tabindex`, even a negative one, not disabled, and shown. Of SVG and MathML, whose elements are never disabled, a
 * `tabindex` makes an element focusable, and its `href`, or `xlink:href`, a link of SVG (the `<a>` of MathML takes no
 * focus), unless SVG never renders it (see {@link isNeverRendered}). A `hidden` or `inert` ancestor is not read: the
 * walk of {@link collectTabbables} skips their content, and the strict `focus()` of `@xaendar/core/testing` reads them
 * itself.
 *
 * @param element - The element.
 * @returns `true` when the element can hold the focus.
 */
export function isFocusable(element: FocusableElement): boolean {
  const focusable = element instanceof HTMLElement
    ? element.matches(FOCUSABLE) && !isDisabled(element) && !isDisabledByFieldset(element)
    : (element.hasAttribute('tabindex') || isSvgLink(element)) && !isNeverRendered(element);
  return focusable && isShown(element);
}

/**
 * Tells whether an element is a link of SVG: an `<a>` of its namespace with an `href`, or an `xlink:href`.
 *
 * @param element - The element.
 * @returns `true` when the element is a link of SVG.
 */
function isSvgLink(element: Element): boolean {
  return element.namespaceURI === SVG_NAMESPACE && element.localName === 'a' && (element.hasAttribute('href') || element.hasAttributeNS(XLINK_NAMESPACE, 'href'));
}

/**
 * Tells whether SVG never renders an element: one of the {@link NEVER_RENDERED} elements, or one written in them (the
 * link of a `<defs>` a `<use>` shows elsewhere, the group of a `<symbol>`), which `focus()` leaves without the focus.
 *
 * @param element - The element, of SVG or MathML.
 * @returns `true` when the element is never rendered.
 */
function isNeverRendered(element: Element): boolean {
  for (let node: Element | null = element; node?.namespaceURI === SVG_NAMESPACE; node = node.parentElement) {
    if (NEVER_RENDERED.has(node.localName)) {
      return true;
    }
  }

  return false;
}

/**
 * Tells whether an element has the methods of the focus: an HTML, SVG or MathML one, unlike the element of another
 * namespace.
 *
 * @param element - The element.
 * @returns `true` when the element can be given the focus.
 */
function hasFocusMethods(element: Element): element is FocusableElement {
  return typeof (element as Partial<FocusableElement>).focus === 'function';
}

/**
 * Tells whether an element is disabled by its `disabled` property: the boolean of a form control, or the value of the
 * input (or model) `disabled` of a component, whose property is the signal, read untracked.
 *
 * @param element - The element.
 * @returns `true` when the element is disabled.
 */
export function isDisabled(element: Element): boolean {
  const disabled = (element as { disabled?: unknown }).disabled;
  return Boolean(typeof disabled === 'function' ? (globalThis as unknown as SignalGlobal).Signal.subtle.untrack(disabled as () => unknown) : disabled);
}

/**
 * Tells whether the browser shows an element: rendered (no `display: none` on it or its ancestors) and visible (no
 * `visibility: hidden`). `true` where `checkVisibility` is missing.
 *
 * @param element - The element.
 * @returns `true` when the element is shown.
 */
export function isShown(element: Element): boolean {
  return element.checkVisibility === undefined || element.checkVisibility(VISIBILITY_CHECK);
}

/**
 * Tells whether a disabled `<fieldset>` disables a form control: one of its descendants, outside of its first
 * `<legend>`, which the browser cannot focus nor change although its own `disabled` is `false` (happy-dom does not
 * match it with `:disabled`).
 *
 * @param element - The element.
 * @returns `true` when a fieldset disables it.
 */
export function isDisabledByFieldset(element: Element): boolean {
  if (!element.matches(FORM_CONTROLS)) {
    return false;
  }

  for (let fieldset = element.closest('fieldset[disabled]'); fieldset; fieldset = fieldset.parentElement?.closest('fieldset[disabled]') ?? null) {
    if (!fieldset.querySelector(':scope > legend')?.contains(element)) {
      return true;
    }
  }

  return false;
}
