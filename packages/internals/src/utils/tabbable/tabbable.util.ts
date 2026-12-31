import type { FocusableElement } from '../../types/focusable-element.type';
import type { TabbableOptions } from '../../types/tabbable-options.type';
import { membersOf } from '../form-members/form-members.util';

/**
 * The part of the global `Signal` of `@xaendar/signals` read here (`Signal.subtle.untrack`), typed locally since this
 * package depends on no other: read when called, so this module can be loaded before the signals are.
 */
type SignalGlobal = { Signal: { subtle: { untrack<Value>(fn: () => Value): Value } } };

/**
 * The HTML elements the browser can focus by their nature, wherever they are but in an editable text the links (see
 * {@link isEdited}).
 */
const CONTROLS = 'a[href], area[href], button, input:not([type="hidden"]), select, textarea, summary, iframe, object, embed, audio[controls], video[controls]';

/**
 * The HTML elements the browser can focus: the {@link CONTROLS}, an editable text and the ones with a `tabindex`.
 */
const FOCUSABLE = `${CONTROLS}, [contenteditable]:not([contenteditable="false"]), [tabindex]`;

/**
 * The form controls a disabled `<fieldset>` disables (see `isDisabledByFieldset`).
 */
const FORM_CONTROLS = 'button, input, select, textarea';

/**
 * The values of `overflow-x` and `overflow-y` the user scrolls an element with.
 */
const SCROLLABLE = /auto|scroll/;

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
 * assigned to them, a slot forwarded into the slot of another component in its place, or to the fallback content of a
 * slot no element is assigned to. A hidden or inert HTML element is left out with all its content, an element not
 * rendered or `visibility: hidden` alone, a host or a slot not rendered (see {@link isRendered}), or with a negative
 * `tabindex` (see {@link isSkippedScope}), with what it shows. A host delegating its focus is no stop, the elements of
 * its shadow root are. The elements of SVG and MathML the Tab key reaches count: a link of SVG, an element with a
 * `tabindex`. Of the radios of a group (same `name`, form and tree), only the one the Tab key reaches is listed: the one
 * holding the focus, else the one checked, else the first one (the last one going backward). The order of a positive
 * `tabindex` is not followed.
 *
 * @param container - The element whose descendants are collected, itself excluded.
 * @param options - The element listed tabbable or not, the direction of the Tab key, and whether the elements with
 *   `autofocus` it does not reach are listed.
 * @returns The elements, in order.
 */
export function collectTabbables(container: Element, { including, backward, autofocus = false }: TabbableOptions = {}): FocusableElement[] {
  const tabbables = new Array<FocusableElement>();
  collectTabbablesOf(container, tabbables, including, autofocus);
  return keepReachedRadios(tabbables, including, backward);
}

/**
 * Gives the active element of a document or of a shadow root.
 *
 * @param root - The document, a shadow root, or the top of the nodes of an element out of the document.
 * @returns The element holding the focus, or the host of the shadow root holding it, `null` when the root holds none.
 */
export function readActiveElement(root: Node | DocumentOrShadowRoot): FocusableElement | null {
  try {
    return (root as Partial<DocumentOrShadowRoot>).activeElement as FocusableElement | null | undefined ?? null;
  } catch {
    // happy-dom's `activeElement` of a shadow root the focus is not in throws, where the browser gives `null`, when the
    // element holding the focus is in another shadow root
    return null;
  }
}

/**
 * Gives the element holding the focus, inside the shadow roots of the components holding it.
 *
 * @param root - The document, or a shadow root, whose active element is read.
 * @returns The innermost element holding the focus, or `null` when none does.
 */
export function deepActiveElement(root: DocumentOrShadowRoot = document): FocusableElement | null {
  let active = readActiveElement(root);
  for (let inner = active; inner; inner = inner.shadowRoot && readActiveElement(inner.shadowRoot)) {
    active = inner;
  }

  return active;
}

/**
 * Adds to a list the elements the Tab key reaches among the children a parent shows: the children of its shadow root,
 * the elements assigned to a slot, else its own children. A host or a slot not rendered shows none: happy-dom's
 * `checkVisibility` of the elements it shows does not read past a shadow root, or past the slot of an assigned element,
 * where the browser's follows the flat tree; one `checkVisibility` of the host or the slot tells it here alike. The
 * assigned elements are read without flattening: a slot forwarded into the slot of another component is a child of
 * its own, `hidden`, `inert` and not rendered read on it before the elements assigned to it, or its fallback content,
 * in the order the flattening gives. What a host or a slot with a negative `tabindex` shows is left out, unless the
 * element holding the focus is in it, from which the Tab key goes to its neighbours there.
 *
 * @param parent - The parent: an element, a host or a slot.
 * @param tabbables - The list the elements are added to.
 * @param including - An element added where it is, tabbable or not.
 * @param autofocus - Whether an element with `autofocus` the browser can focus is added, tabbable or not.
 * @returns `true` when the Tab key reaches one of the elements the parent shows, whatever the options add.
 */
function collectTabbablesOf(parent: Element, tabbables: FocusableElement[], including: Element | null | undefined, autofocus: boolean): boolean {
  const assigned = parent instanceof HTMLSlotElement ? parent.assignedElements() : undefined;
  const listed = assigned?.length ? assigned : undefined;
  const members = membersOf(parent);
  if ((listed || members.shadowRoot) && !isRendered(parent)) {
    return false;
  }

  let reached = false;
  let index = 0;
  for (let child = listed ? listed[0] : (members.shadowRoot ?? members).firstElementChild; child; child = listed ? listed[++index] : membersOf(child).nextElementSibling) {
    // `hidden` and `inert` are attributes of HTML: the browser shows, and focuses, an SVG or MathML element having one
    if (child instanceof HTMLElement && hidesContent(child)) {
      continue;
    }

    const start = tabbables.length;
    const focusable = hasFocusMethods(child) ? child : null;
    let tabbable = focusable !== null && isTabbable(focusable, false);
    if (focusable && (child === including || tabbable || (autofocus && membersOf(child).hasAttribute('autofocus') && isFocusable(focusable, false)))) {
      tabbables.push(focusable);
    }

    let holdsTabbable = collectTabbablesOf(child, tabbables, including, autofocus);
    if (isSkippedScope(child)) {
      holdsTabbable = false;
      if (!tabbables.includes(including as FocusableElement, start)) {
        // `focus()` still reaches the elements with `autofocus`
        tabbables.push(...tabbables.splice(start).filter(element => autofocus && membersOf(element).hasAttribute('autofocus')));
      }
    }

    /*
      N.B. Deliberate: told once its content is visited, never by `isKeyboardScroller`, which visits it again: elements that
      scroll nested in one another, as the HTML of a user may write them, would take a time doubling with each one
    */
    if (focusable && !tabbable && !holdsTabbable && isScrollable(focusable) && isTabbable(focusable, true)) {
      tabbable = true;
      if (child !== including) {
        tabbables.splice(start, 0, focusable);
      }
    }

    reached ||= tabbable || holdsTabbable;
  }

  return reached;
}

/**
 * Tells whether an attribute of an element hides it with its content, or makes them inert.
 *
 * @param element - The element.
 * @returns `true` when it has `hidden` or `inert`.
 */
function hidesContent(element: HTMLElement): boolean {
  const members = membersOf(element);
  return members.hasAttribute('hidden') || members.hasAttribute('inert');
}

/**
 * Tells whether the Tab key goes over an element with all it shows: a host or a slot with a negative `tabindex`, as the
 * items of `@@rovingFocus` it does not reach.
 *
 * @param element - The element.
 * @returns `true` when nothing it shows is reached from outside it.
 */
function isSkippedScope(element: Element): boolean {
  return (membersOf(element).shadowRoot !== null || element instanceof HTMLSlotElement) && parseInt(membersOf(element).getAttribute('tabindex') ?? '', 10) < 0;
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
 * Tells whether the Tab key reaches an element: one the browser can focus, without a negative `tabindex`, which does not
 * delegate its focus to its shadow root.
 *
 * @param element - The element.
 * @param scroller - Whether it is an element scrolled with the keys (see {@link isFocusable}).
 * @returns `true` when the Tab key reaches it.
 */
function isTabbable(element: FocusableElement, scroller: boolean): boolean {
  // Without an attribute a focusable element is tabbable: `tabIndex` differs between engines for `contenteditable`
  const members = membersOf(element);
  return (!members.hasAttribute('tabindex') || members.tabIndex >= 0) && !members.shadowRoot?.delegatesFocus && isFocusable(element, scroller);
}

/**
 * Tells whether the browser can focus an element, by the Tab key or by code: focusable by its nature or by a
 * `tabindex`, even a negative one, not disabled, and shown. Of SVG and MathML, whose elements are never disabled, a
 * `tabindex` makes an element focusable, and its `href`, or `xlink:href`, a link of SVG (the `<a>` of MathML takes no
 * focus), unless SVG never renders it (see {@link isNeverRendered}). A link of an editable text takes no focus (see
 * {@link isEdited}). An element that scrolls and holds nothing to reach is focusable (see
 * {@link isKeyboardScroller}), an `<object>` only when it shows a document. A `hidden` or `inert` ancestor is not read:
 * the walk of {@link collectTabbables} skips their content, and the strict `focus()` of `@xaendar/core/testing` reads
 * them with {@link isHiddenOrInert}.
 *
 * @param element - The element.
 * @param scroller - Whether it is an element scrolled with the keys, when the caller knows: read from it by default.
 * @returns `true` when the element can hold the focus.
 */
export function isFocusable(element: FocusableElement, scroller?: boolean): boolean {
  const focusable = element instanceof HTMLElement
    ? (isNaturallyFocusable(element) || (scroller ?? isKeyboardScroller(element))) && !isDisabled(element) && !isDisabledByFieldset(element)
    : (element.hasAttribute('tabindex') || isSvgLink(element)) && !isNeverRendered(element);
  return focusable && !isEdited(element) && isShown(element);
}

/**
 * Tells whether an HTML element is one the browser focuses by its nature or by a `tabindex`: one of {@link FOCUSABLE},
 * an `<object>` without `tabindex` only when it shows a document, not an image or its fallback content.
 *
 * @param element - The element.
 * @returns `true` when the element is one of them.
 */
function isNaturallyFocusable(element: HTMLElement): boolean {
  return membersOf(element).matches(FOCUSABLE) && (!(element instanceof HTMLObjectElement) || !!element.contentWindow || element.hasAttribute('tabindex'));
}

/**
 * Tells whether the browser focuses an element to scroll it with the keys: one whose content overflows and that the user
 * can scroll, holding no element the Tab key reaches. Safari gives the focus to none: `@@focusTrap` moves the focus to it
 * itself, going on to the next element when it takes none.
 *
 * @param element - The element.
 * @returns `true` when the element is scrolled with the keys.
 */
export function isKeyboardScroller(element: Element): boolean {
  return isScrollable(element) && !collectTabbables(element).length;
}

/**
 * Tells whether the content of an element overflows it, and the user can scroll it.
 *
 * @param element - The element.
 * @returns `true` when the user can scroll it.
 */
function isScrollable(element: Element): boolean {
  const { scrollWidth, clientWidth, scrollHeight, clientHeight } = membersOf(element);
  const overflowsX = scrollWidth > clientWidth;
  const overflowsY = scrollHeight > clientHeight;
  if (!overflowsX && !overflowsY) {
    return false;
  }

  const { overflowX, overflowY } = getComputedStyle(element);
  return (overflowsX && SCROLLABLE.test(overflowX)) || (overflowsY && SCROLLABLE.test(overflowY));
}

/**
 * Tells whether an element without a `tabindex` is a part of the editable text it is in, which the browser gives no focus:
 * a link, of HTML or SVG, whose user edits it instead of following it, or another `contenteditable`, whose text is the
 * one of the outer. A control (a `<button>`), and an element with `contenteditable="false"`, is no part of it.
 *
 * @param element - The element.
 * @returns `true` when the element is edited with the text around it.
 */
function isEdited(element: Element): boolean {
  const members = membersOf(element);
  const own = members.getAttribute('contenteditable');
  const candidate = own !== 'false' && (members.localName === 'a' || (own !== null && !members.matches(CONTROLS)));
  const editable = candidate && !members.hasAttribute('tabindex') ? membersOf(members.parentElement)?.closest('[contenteditable]') : null;
  return !!editable && editable.getAttribute('contenteditable') !== 'false';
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
  const { disabled } = membersOf(element) as { disabled?: unknown };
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
  const members = membersOf(element);
  return members.checkVisibility === undefined || members.checkVisibility(VISIBILITY_CHECK);
}

/**
 * Tells whether the browser renders an element: no `display: none` (nor `content-visibility: hidden`) on it or on its
 * ancestors, as `checkVisibility` reads them. An element with `display: contents`, which has no box (a slot, a host
 * styled so), is rendered when its parent in the flat tree is: the slot it is assigned to, else its parent, else the
 * host of its shadow root (happy-dom's `checkVisibility` tells it hidden when it has no element child, browsers may
 * too). happy-dom's `checkVisibility` does not read past a shadow root nor the slot of an assigned element, and it has
 * no `assignedSlot`: the callers check the hosts and the slots above themselves (the walk of {@link collectTabbables},
 * {@link isHiddenOrInert}). `true` where `checkVisibility` is missing.
 *
 * @param element - The element.
 * @returns `true` when the element is rendered.
 */
export function isRendered(element: Element): boolean {
  const members = membersOf(element);
  if (members.checkVisibility === undefined || members.checkVisibility()) {
    return true;
  }

  const parent = members.assignedSlot ?? members.parentElement ?? (members.getRootNode() as Partial<ShadowRoot>).host ?? null;
  return parent !== null && getComputedStyle(element).display === 'contents' && isRendered(parent);
}

/**
 * Tells whether the browser renders no box for an element, or makes it inert, reading its ancestors in the flat tree
 * (the slot it is assigned to, the host of its shadow root), which happy-dom's `checkVisibility` does not cross: it is
 * in a `hidden` or `inert` HTML element, itself included; it is a child of a host assigned to no slot of its shadow
 * root; or a slot it is assigned to, or a host above it, is not rendered ({@link isRendered}). Read by the strict
 * `focus()` of `@xaendar/core/testing` up to the document, and by `@@rovingFocus` of `@xaendar/directives` up to the
 * container of its items, at each key: only the ancestors below the container are read.
 *
 * @param element - The element.
 * @param container - The ancestor in the flat tree the walk stops at, itself not read: none for the whole tree.
 * @returns `true` when the element is hidden or inert.
 */
export function isHiddenOrInert(element: Element, container: Element | null = null): boolean {
  for (let node: Element | null = element; node !== null && node !== container;) {
    if (node instanceof HTMLElement && hidesContent(node)) {
      return true;
    }

    const parent: Element | null = membersOf(node).parentElement;
    const root: ShadowRoot | null | undefined = membersOf(parent)?.shadowRoot;
    if (root) {
      node = assignedSlotOf(node, root);
      if (!node || !isRendered(node)) {
        return true;
      }
    } else if (parent) {
      node = parent;
    } else {
      node = (node.getRootNode() as Partial<ShadowRoot>).host ?? null;
      if (node && node !== container && !isRendered(node)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Gives the slot of a shadow root a child of its host is assigned to: its `assignedSlot`, which happy-dom lacks,
 * else the slot of the root whose assigned elements hold it.
 *
 * @param child - A child of the host.
 * @param root - The shadow root of the host.
 * @returns The slot, `null` when the child is assigned to none.
 */
function assignedSlotOf(child: Element, root: ShadowRoot): HTMLSlotElement | null {
  if ('assignedSlot' in child) {
    return membersOf(child).assignedSlot;
  }

  const slots = root.querySelectorAll('slot');
  for (let i = 0; i < slots.length; i++) {
    if (slots[i].assignedElements().includes(child)) {
      return slots[i];
    }
  }

  return null;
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
  if (!membersOf(element).matches(FORM_CONTROLS)) {
    return false;
  }

  for (let fieldset = element.closest('fieldset[disabled]'); fieldset; fieldset = membersOf(fieldset.parentElement)?.closest('fieldset[disabled]') ?? null) {
    if (!fieldset.querySelector(':scope > legend')?.contains(element)) {
      return true;
    }
  }

  return false;
}
