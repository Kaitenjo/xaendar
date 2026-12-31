// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { fromInnerControl } from './inner-control.utils';

/**
 * Dispatches a click on a target, telling what `fromInnerControl` says of it on the element.
 */
function clickFrom(target: Element, element: Element): boolean {
  let inner: boolean | undefined;
  element.addEventListener('click', event => inner = fromInnerControl(event, element), { once: true });
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  return inner!;
}

afterEach(() => document.body.replaceChildren());

describe('fromInnerControl', () => {
  it('tells the events of a control inside the element, at any depth', () => {
    const card = document.createElement('div');
    card.innerHTML = '<p><b>Text</b></p><button><i>Icon</i></button><a href="/x">Link</a><a>Anchor</a><span tabindex="-1">Focusable</span><span contenteditable="false">Plain</span><input>';
    document.body.append(card);
    expect(clickFrom(card, card)).toBe(false);
    expect(clickFrom(card.querySelector('b')!, card)).toBe(false);
    expect(clickFrom(card.querySelector('i')!, card)).toBe(true);
    expect(clickFrom(card.querySelector('a[href]')!, card)).toBe(true);
    expect(clickFrom(card.querySelector('a:not([href])')!, card)).toBe(false);
    expect(clickFrom(card.querySelector('[tabindex]')!, card)).toBe(true);
    expect(clickFrom(card.querySelector('[contenteditable]')!, card)).toBe(false);
    expect(clickFrom(card.querySelector('input')!, card)).toBe(true);
  });

  it('ignores the element itself, a control holding it and the nodes that are no element', () => {
    const button = document.createElement('button');
    const card = document.createElement('div');
    card.setAttribute('tabindex', '0');
    card.append('Text');
    button.append(card);
    document.body.append(button);
    expect(clickFrom(card, card)).toBe(false);
    let inner: boolean | undefined;
    card.addEventListener('click', event => inner = fromInnerControl(event, card), { once: true });
    card.firstChild!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(inner).toBe(false);
  });

  it('looks through a form with a field named as the method it calls', () => {
    const card = document.createElement('div');
    card.innerHTML = '<form><p>Text</p><button>Send</button></form>';
    document.body.append(card);
    // as a browser gives it, which happy-dom does not
    Object.defineProperty(card.firstElementChild, 'matches', { value: document.createElement('input') });
    expect(clickFrom(card.querySelector('p')!, card)).toBe(false);
    expect(clickFrom(card.querySelector('button')!, card)).toBe(true);
  });

  it('looks inside the shadow roots the element holds', () => {
    const host = document.createElement('div');
    const card = document.createElement('div');
    card.append(host);
    host.attachShadow({ mode: 'open' }).innerHTML = '<button>Inside</button>';
    document.body.append(card);
    expect(clickFrom(host.shadowRoot!.querySelector('button')!, card)).toBe(true);
  });
});
