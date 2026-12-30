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
 * @param focusVisible - Whether the element shows the focus ring, the browser deciding by default.
 */
export function focusOn(target: Element | null | undefined, focusVisible?: boolean): void {
  if (target instanceof HTMLElement) {
    if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) {
      target.setAttribute('tabindex', '-1');
    }

    target.focus({ preventScroll: true, focusVisible });
    return;
  }

  (activeElement() as Partial<HTMLElement> | null)?.blur?.();
}

/**
 * Makes Tab go on from an element, as the browser does from the one of the fragment of a document it loads: one that
 * can take the focus takes it, another one too, without the focus ring the browser shows for none on a page just opened.
 * Where the ring is there all the same (a Chromium without `focusVisible`), it only holds the focus for the time of the
 * call, enough for Tab to go on from it.
 *
 * @param target - The element.
 */
export function startFrom(target: Element): void {
  const held = target instanceof HTMLElement && target.tabIndex < 0 && !target.hasAttribute('tabindex');
  focusOn(target, held ? false : undefined);
  if (held && target.matches(':focus-visible')) {
    target.blur();
  }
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
