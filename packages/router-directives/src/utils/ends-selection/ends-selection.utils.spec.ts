// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { endsSelection } from './ends-selection.utils';

/**
 * What an engine gives as selected: its text, and the node it starts in from the shadow roots given, or none.
 */
type Selected = { readonly text?: string, readonly from: (roots: readonly ShadowRoot[]) => Node };

/**
 * Creates a card holding a text and a component with a text in its shadow root, next to a text of the page.
 */
function page(): { card: HTMLElement, text: Text, nested: HTMLElement, deep: Text, outside: Text } {
  document.body.innerHTML = '<p>outside</p><div><p>card</p><span></span></div>';
  const card = document.body.lastElementChild as HTMLElement;
  const nested = card.lastElementChild as HTMLElement;
  nested.attachShadow({ mode: 'open' }).innerHTML = '<p>deep</p>';
  return { card, nested, text: card.firstElementChild!.firstChild as Text, deep: nested.shadowRoot!.firstChild!.firstChild as Text, outside: document.body.firstElementChild!.firstChild as Text };
}

/**
 * Selects as an engine with `getComposedRanges` does.
 */
function select({ text = 'text', from }: Selected): void {
  vi.stubGlobal('getSelection', () => ({ toString: () => text, getComposedRanges: ({ shadowRoots }: { shadowRoots: ShadowRoot[] }) => [{ startContainer: from(shadowRoots) }] }));
}

/**
 * Clicks a node, the listener on an element.
 */
function click(target: Node, element: Element, init: MouseEventInit = { detail: 1 }): boolean | undefined {
  let ends: boolean | undefined;
  element.addEventListener('click', event => {
    ends = endsSelection(event as MouseEvent);
  }, { once: true });
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, ...init }));
  return ends;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('endsSelection', () => {
  it('tells the click ending a selection of the text of the element, not the one of a script nor of nothing selected', () => {
    const { card, text } = page();
    select({ from: () => text });
    expect(click(card, card)).toBe(true);
    expect(click(card, card, { detail: 0 })).toBe(false);
    select({ text: '', from: () => text });
    expect(click(card, card)).toBe(false);
    vi.stubGlobal('getSelection', () => null);
    expect(click(card, card)).toBe(false);
  });

  it('tells it of a form with fields named as the methods it calls', () => {
    const { card, text } = page();
    const form = document.createElement('form');
    form.append(text);
    card.append(form);
    // as a browser gives them, which happy-dom does not
    Object.defineProperties(form, { contains: { value: document.createElement('input') }, getRootNode: { value: document.createElement('input') } });
    select({ from: () => text });
    expect(click(form, card)).toBe(true);
  });

  it('ignores a selection made elsewhere, in another part of the element too, which stays while an element is clicked', () => {
    const { card, nested, text, outside } = page();
    select({ from: () => outside });
    expect(click(card, card)).toBe(false);
    select({ from: () => text });
    expect(click(nested, card)).toBe(false);
  });

  it('finds a selection in the shadow root clicked, of a component in the element or of the element itself', () => {
    const { card, nested, deep } = page();
    // out of the roots given an engine gives the host in its place
    select({ from: roots => roots.includes(nested.shadowRoot!) ? deep : document.body });
    expect(click(deep.parentNode!, card)).toBe(true);
    expect(click(deep.parentNode!, nested)).toBe(true);
    expect(click(card, card)).toBe(false);
  });

  it('reads the selection of the shadow root, else of the document, without getComposedRanges', () => {
    const { card, nested, text, deep } = page();
    const range = (startContainer: Node): object => ({ toString: () => 'text', getRangeAt: () => ({ startContainer }) });
    vi.stubGlobal('getSelection', () => range(text));
    Object.assign(document, { getSelection: undefined });
    expect(click(card, card)).toBe(true);
    Object.assign(nested.shadowRoot!, { getSelection: () => range(deep) });
    vi.stubGlobal('getSelection', () => range(document.body));
    expect(click(deep.parentNode!, card)).toBe(true);
    Reflect.deleteProperty(document, 'getSelection');
  });

  it('takes the click where getComposedRanges refuses its options', () => {
    const { card } = page();
    vi.stubGlobal('getSelection', () => ({ toString: () => 'text', getComposedRanges: () => {
      throw new TypeError();
    } }));
    expect(click(card, card)).toBe(false);
  });
});
