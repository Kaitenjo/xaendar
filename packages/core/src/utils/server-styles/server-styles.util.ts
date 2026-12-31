import { inlineStyleOf, membersOf } from '@xaendar/internals/dom';
import { _SERVER_STYLE_ATTRIBUTE } from '../../costants';

/**
 * The selector of the elements of a tree whose inline style the server moved into the `<style>` of the tree: the
 * `<style>` holds the attribute too, and no template renders one.
 */
const STYLED_ELEMENTS = `[${_SERVER_STYLE_ATTRIBUTE}]:not(style)`;

/**
 * Moves into the inline style of the elements of a declarative shadow root the declarations the server wrote for them
 * into the `<style>` of the root (see `_SERVER_STYLE_ATTRIBUTE`), before the `<style>` is removed: the elements are then
 * the ones the server would have written with their `style` attribute, which the hydration adopts, writing only what
 * differs. All of them at once, the ones of a `@hydrate` and the elements of components waiting for a trigger included,
 * since the `<style>` goes with the hydration of the component. Written through the CSSOM, which a
 * `Content-Security-Policy` allows.
 *
 * The `<style>` of a part of a streamed page holds the number of the part, and its rules are the ones of the elements of
 * the part (`3.0`): it is adopted before the one of the root, which would take them for its own.
 *
 * @param root - The shadow root.
 * @param style - The `<style>` of the root, still in it.
 */
export function adoptServerStyles(root: ShadowRoot, style: HTMLStyleElement): void {
  const { sheet } = style;
  const part = style.getAttribute(_SERVER_STYLE_ATTRIBUTE);
  const elements = root.querySelectorAll(part ? `[${_SERVER_STYLE_ATTRIBUTE}^="${part}."]` : STYLED_ELEMENTS);
  for (let i = 0; i < elements.length; i++) {
    adoptServerStyle(elements[i], sheet);
  }
}

/**
 * Moves into the inline style of the element of a component no other component adopts, the root of a page or one a
 * static component renders, the declarations the server wrote for it (see {@link adoptServerStyles}): the `<style>`
 * right before the root of a page, or the one of the shadow root of the static component, which stays.
 *
 * @param element - The element of the component, hydrating.
 */
export function adoptHostServerStyle(element: Element): void {
  if (membersOf(element).hasAttribute(_SERVER_STYLE_ATTRIBUTE)) {
    adoptServerStyle(element, findServerStyle(element)?.sheet ?? null);
  }
}

/**
 * Moves into the inline style of an element the declarations of its rule, the one at the index its attribute holds,
 * removing the attribute, so that the rule no longer applies to it: the bindings of the browser change the inline style
 * from then on. Without a rule, as when a `Content-Security-Policy` blocked the `<style>`, the element only loses the
 * attribute, and the hydration writes its style.
 *
 * @param element - The element.
 * @param sheet - The stylesheet of the `<style>` of its tree, `null` when the browser applied none.
 */
function adoptServerStyle(element: Element, sheet: CSSStyleSheet | null): void {
  // After the number of the part of a streamed page holding the element, if any
  const index = membersOf(element).getAttribute(_SERVER_STYLE_ATTRIBUTE)!;
  const rule = sheet?.cssRules[Number(index.slice(index.indexOf('.') + 1))] as CSSStyleRule | undefined;
  membersOf(element).removeAttribute(_SERVER_STYLE_ATTRIBUTE);
  if (rule?.style.length) {
    inlineStyleOf(element).cssText = rule.style.cssText;
  }
}

/**
 * Finds the `<style>` holding the rule of an element: among the first children of its shadow root, or the element right
 * before it, for the root of a page.
 *
 * @param element - The element.
 * @returns The `<style>`, `null` when there is none.
 */
function findServerStyle(element: Element): HTMLStyleElement | null {
  const members = membersOf(element);
  const root = members.getRootNode();
  const inShadowRoot = root instanceof ShadowRoot;
  let node = inShadowRoot ? root.firstElementChild : members.previousElementSibling;
  while (node?.localName === 'style') {
    const part = node.getAttribute(_SERVER_STYLE_ATTRIBUTE);
    // The ones of the parts of a streamed page, which name their part, come before the one of the shadow root
    if (part !== null && (!part || !inShadowRoot || members.getAttribute(_SERVER_STYLE_ATTRIBUTE)!.startsWith(`${part}.`))) {
      return node as HTMLStyleElement;
    }

    node = inShadowRoot ? node.nextElementSibling : null;
  }

  return null;
}
