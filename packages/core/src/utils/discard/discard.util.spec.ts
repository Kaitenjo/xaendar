// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { _DISCARD_KEY } from '../../costants';
import { discard } from './discard.util';

describe('discard()', () => {
  afterEach(() => document.body.replaceChildren());

  /**
   * Creates an element told to be destroyed as a component is, recording its name.
   */
  function component(name: string, discarded: string[]): HTMLElement {
    return Object.assign(document.createElement(`x-${name}`), { [_DISCARD_KEY]: () => discarded.push(name) });
  }

  it('destroys a component out of the document, then the ones inside it, through the shadow roots', () => {
    const discarded: string[] = [];
    const card = component('card', discarded);
    const slotted = card.appendChild(document.createElement('p')).appendChild(component('slotted', discarded));
    slotted.attachShadow({ mode: 'open' }).append(component('inner', discarded));
    card.attachShadow({ mode: 'open' }).append(component('shadow', discarded));

    discard(card);

    expect(discarded).toEqual(['card', 'slotted', 'inner', 'shadow']);
  });

  it('destroys the components inside an element that is no component', () => {
    const discarded: string[] = [];
    const holder = document.createElement('xd-portal');
    holder.attachShadow({ mode: 'open' }).append(component('menu', discarded));

    discard(holder);

    expect(discarded).toEqual(['menu']);
  });

  it('destroys the components inside a form whatever the names of its fields', () => {
    const discarded: string[] = [];
    const form = document.createElement('form');
    form.append(component('rating', discarded));
    for (const name of ['isConnected', 'querySelectorAll', 'shadowRoot']) {
      Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
    }

    discard(form);

    expect(discarded).toEqual(['rating']);
  });

  it('tells only the component while it is in the document: who removes it destroys the ones inside it', () => {
    const discarded: string[] = [];
    const card = document.body.appendChild(component('card', discarded));
    card.append(component('slotted', discarded));

    discard(card);

    expect(discarded).toEqual(['card']);
  });
});
