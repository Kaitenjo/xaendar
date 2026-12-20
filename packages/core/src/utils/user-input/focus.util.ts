import { collectTabbables, deepActiveElement, isFocusable } from '@xaendar/internals';
import { INTERNAL_SHADOW_ROOT } from '../../costants';
import { getWebComponentMetadata } from '../get-metadata/get-metadata.util';

/**
 * Whether the warning of a document without the focus was given: once per test file, which loads this module again.
 */
let warned = false;

/**
 * Gives the element holding the focus, inside the shadow roots of the components holding it: the `<input>` a component
 * renders, where `document.activeElement` gives the component.
 *
 * @example
 * ```ts
 * expect(activeElement()).toBe(fixture.query('input'));
 * ```
 *
 * @param root - The document, or a shadow root, whose active element is read: the document by default.
 * @returns The innermost element holding the focus, `document.body` when no element does, or `null` when the
 *   document has no body.
 */
export function activeElement(root?: DocumentOrShadowRoot): Element | null {
  return deepActiveElement(root);
}

/**
 * Focuses an element as the browser lets the user or a script do, which happy-dom does not check: it refuses an element
 * not in the document, disabled (a form control, by its own `disabled` or a disabled `<fieldset>`; a component, by its
 * input `disabled`), in a `hidden` or `inert` element, a component's shadow root included, not rendered
 * (`display: none`) or `visibility: hidden`, or one the browser does not focus by its nature (a `<div>`, an `<a>`
 * without `href`) without a `tabindex`. A component whose shadow root delegates the focus (`shadowRoot: {
 * delegatesFocus: true }` of `@WebComponent`, read from its declaration too, since happy-dom drops the option) gives it
 * to its first element with `autofocus`, else to its first element the Tab key reaches, and keeps it when an element of
 * its shadow root holds it already. The `focus`, `focusin`, `blur` and `focusout` events are the browser's. Call
 * `await whenStable()` before reading what their listeners changed.
 *
 * In a browser, a document without the focus (`document.hasFocus()` `false`, a window in the background) changes the
 * focus without dispatching any of these events: a warning tells it once.
 *
 * @example
 * ```ts
 * expect(focus(fixture.query('button[disabled]')!)).toBe(false);
 * expect(focus(fixture.query('input')!)).toBe(true);
 * ```
 *
 * @param element - The element to focus.
 * @returns Whether the element holds the focus once the listeners of the focus events ran, the element its shadow root
 *   delegates the focus to for a component delegating it.
 */
export function focus(element: Element): boolean {
  if (!element.isConnected || isHiddenOrInert(element)) {
    return false;
  }

  if (delegatesFocus(element)) {
    const active = activeElement();
    if (active !== element && holdsFocus(element, active)) {
      return true;
    }

    const delegates = collectTabbables(element, { autofocus: true });
    const delegate = delegates.find(candidate => candidate.hasAttribute('autofocus')) ?? delegates[0];
    return delegate !== undefined && focus(delegate);
  }

  if (typeof (element as Partial<HTMLOrSVGElement>).focus !== 'function' || !isFocusable(element as Element & HTMLOrSVGElement)) {
    return false;
  }

  if (activeElement() !== element) {
    warnWithoutDocumentFocus();
    (element as Element & HTMLOrSVGElement).focus();
  }

  return activeElement() === element;
}

/**
 * Takes the focus away from the element holding it, as the browser does when the user clicks outside of it: `blur` and
 * `focusout` are dispatched (a form field marks itself touched on `focusout`), and `document.body` becomes the active
 * element. Given an element, only the focus it holds is taken away: its own, or the one of an element of its shadow
 * root, which the document reads as the component's.
 *
 * @example
 * ```ts
 * typeText(input, 'x');
 * blur();
 * await whenStable();
 * ```
 *
 * @param element - The element losing the focus: the element holding it by default.
 */
export function blur(element?: Element): void {
  const active = activeElement();
  if (active && active !== document.body && (!element || holdsFocus(element, active))) {
    (active as Element & HTMLOrSVGElement).blur();
  }
}

/**
 * Warns, the first time only, that the document does not hold the focus: the browser then changes the active element
 * without dispatching the events of the focus. happy-dom always tells the document focused.
 */
export function warnWithoutDocumentFocus(): void {
  if (!warned && !document.hasFocus()) {
    warned = true;
    console.warn('Xaendar: the document does not have the focus (document.hasFocus() is false), so the browser moves the focus without dispatching focus, blur, focusin nor focusout: focus() and tab() of @xaendar/core/testing cannot tell their listeners. Run the tests in a window holding the focus (the headless browser of the test runner does).');
  }
}

/**
 * Tells whether an element holds the focus as its tree reads it: it is the element holding it, or the host of a shadow
 * root holding it, which the document gives as its active element. happy-dom's `activeElement` of a shadow root throws
 * when the focus is in the shadow root of another component, so the hosts are walked up from the element holding it.
 *
 * @param element - The element.
 * @param active - The innermost element holding the focus.
 * @returns `true` when the element, or an element of its shadow roots, holds the focus.
 */
function holdsFocus(element: Element, active: Element | null): boolean {
  for (let node = active; node; node = (node.getRootNode() as Partial<ShadowRoot>).host ?? null) {
    if (node === element) {
      return true;
    }
  }

  return false;
}

/**
 * Tells whether the browser renders no box for an element, or makes it inert: it is in a `hidden` or `inert` HTML
 * element, itself included, in the tree the browser renders, through the slot it is assigned to and the hosts of the
 * shadow roots, which happy-dom does not cross; it is a child of a host assigned to no slot of its shadow root; or a
 * host above it is not rendered (`display: none`), which happy-dom's `checkVisibility` does not read past a shadow root.
 *
 * @param element - The element.
 * @returns `true` when the element is hidden or inert.
 */
function isHiddenOrInert(element: Element): boolean {
  for (let node: Element | null = element; node;) {
    if (node instanceof HTMLElement && (node.hasAttribute('hidden') || node.hasAttribute('inert'))) {
      return true;
    }

    const parent: Element | null = node.parentElement;
    if (parent?.shadowRoot) {
      const child: Element = node;
      node = Array.from(parent.shadowRoot.querySelectorAll('slot')).find(slot => slot.assignedElements().includes(child)) ?? null;
      if (!node) {
        return true;
      }
    } else if (parent) {
      node = parent;
    } else {
      node = (node.getRootNode() as Partial<ShadowRoot>).host ?? null;
      if (node && !node.checkVisibility()) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Tells whether the shadow root of an element delegates the focus: by its option, or by the declaration of the
 * component, since happy-dom drops the option when it attaches the root.
 *
 * @param element - The element.
 * @returns `true` when the element has a shadow root delegating the focus.
 */
function delegatesFocus(element: Element): boolean {
  const root = element.shadowRoot;
  return root !== null && (root.delegatesFocus || getWebComponentMetadata(element.constructor)?.[INTERNAL_SHADOW_ROOT]?.delegatesFocus === true);
}
