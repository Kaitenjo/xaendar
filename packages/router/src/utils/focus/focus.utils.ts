/**
 * Gives the element holding the focus, through the open shadow roots (the walk of `deepActiveElement` of
 * `@xaendar/internals`, which the router does not depend on).
 *
 * @returns The element: the `body` for none, `null` in a document without one.
 */
export function activeElement(): Element | null {
  let active = document.activeElement;
  try {
    while (active?.shadowRoot?.activeElement) {
      active = active.shadowRoot.activeElement;
    }
  } catch {
    // happy-dom's `activeElement` of a shadow root the focus is not in throws, where the browser gives `null`, when the
    // element holding the focus is in another shadow root: `active`, a host in a shadow root, holds it itself
  }

  return active;
}

/**
 * Gives the focus to an element without scrolling to it, the navigation having scrolled the page: one that cannot
 * take it (a heading, a `<main>`) gets `tabindex="-1"` first.
 *
 * @param target - The element, none to give the focus back to the document, as the browser does for a page without
 *   `autofocus`: it never stays on the link followed, an element of the page left.
 */
export function focusOn(target: Element | null | undefined): void {
  if (target instanceof HTMLElement) {
    if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) {
      target.setAttribute('tabindex', '-1');
    }

    target.focus({ preventScroll: true });
    return;
  }

  (activeElement() as Partial<HTMLElement> | null)?.blur?.();
}

/**
 * Gives the focus to the first element with `autofocus` that takes it, in a document or a shadow root and in the open
 * shadow roots it holds, at any depth: one in a closed `<dialog>` takes none.
 *
 * @param root - The document, or the shadow root.
 * @param preventScroll - Whether the page stays where it is when the element is out of view (WebKit scrolls to a field
 *   anyway).
 * @returns Whether an element took it.
 */
export function autofocus(root: Document | ShadowRoot, preventScroll = false): boolean {
  for (const element of root.querySelectorAll<HTMLElement>('*')) {
    if (element.hasAttribute('autofocus')) {
      const left = activeElement();
      element.focus({ preventScroll });
      const active = activeElement();
      // the host of a shadow root may give it to an element inside
      if (active === element || active !== left) {
        return true;
      }
    }

    if (element.shadowRoot && autofocus(element.shadowRoot, preventScroll)) {
      return true;
    }
  }

  return false;
}
