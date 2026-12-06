import { untracked } from '@xaendar/core/signals';

/**
 * The elements the browser can focus by their nature, or by a `tabindex`.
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
 * Collects the elements of a container the Tab key reaches, in the order of the tree the user sees: it goes into the
 * open shadow roots of the components (the `<button>` a component renders) and through their slots, to the elements
 * assigned to them, or to the fallback content of a slot no element is assigned to. A hidden or inert element is left
 * out with all its content, an element not rendered or `visibility: hidden` alone. The order of a positive `tabindex`
 * is not followed.
 *
 * @param container - The element whose descendants are collected, itself excluded.
 * @returns The elements, in order.
 */
export function collectTabbables(container: Element): HTMLElement[] {
  const tabbables = new Array<HTMLElement>();
  collectTabbablesOf(container.shadowRoot ?? container, tabbables);
  return tabbables;
}

/**
 * Gives the element holding the focus, inside the shadow roots of the components holding it.
 *
 * @param root - The document, or a shadow root, whose active element is read.
 * @returns The innermost element holding the focus, or `null` when none does.
 */
export function deepActiveElement(root: DocumentOrShadowRoot = document): HTMLElement | null {
  let active = root.activeElement as HTMLElement | null;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement as HTMLElement | null;
  }

  return active;
}

/**
 * Adds to a list the elements the Tab key reaches among the children a parent shows: the elements assigned to a slot,
 * else its own children.
 *
 * @param parent - The parent: an element, a shadow root or a slot.
 * @param tabbables - The list the elements are added to.
 */
function collectTabbablesOf(parent: Element | ShadowRoot, tabbables: HTMLElement[]): void {
  const assigned = parent instanceof HTMLSlotElement ? parent.assignedElements({ flatten: true }) : undefined;
  const children = assigned?.length ? assigned : parent.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.hasAttribute('hidden') || child.hasAttribute('inert')) {
      continue;
    }

    if (child instanceof HTMLElement && isTabbable(child)) {
      tabbables.push(child);
    }

    collectTabbablesOf(child.shadowRoot ?? child, tabbables);
  }
}

/**
 * Tells whether the Tab key reaches an element: focusable, not disabled, without a negative `tabindex`, and shown.
 *
 * @param element - The element.
 * @returns `true` when the Tab key reaches it.
 */
function isTabbable(element: HTMLElement): boolean {
  // Without an attribute a focusable element is tabbable: `tabIndex` differs between engines for `contenteditable`
  return element.matches(FOCUSABLE)
    && (!element.hasAttribute('tabindex') || element.tabIndex >= 0)
    && !isDisabled(element)
    && !isDisabledByFieldset(element)
    && isShown(element);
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
  return Boolean(typeof disabled === 'function' ? untracked(disabled as () => unknown) : disabled);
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
 * `<legend>`, which the browser cannot focus although its own `disabled` is `false`.
 *
 * @param element - The element.
 * @returns `true` when a fieldset disables it.
 */
function isDisabledByFieldset(element: HTMLElement): boolean {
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
