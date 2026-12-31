// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { looksUpThrough, lookUpFrom } from './lookup-owner.util';

const OWNER = Symbol.for('xaendar.owner');

afterEach(() => {
  delete (globalThis as Record<symbol, unknown>)[OWNER];
  document.body.replaceChildren();
});

describe('lookUpFrom', () => {
  it('gives the element the node its lookups go on from, and tells it to @xaendar/di', () => {
    const element = {} as Element & Record<symbol, unknown>;
    const owner = {} as Node;
    lookUpFrom(element, owner);
    expect(element[OWNER]).toBe(owner);
    expect((globalThis as Record<symbol, unknown>)[OWNER]).toBe(true);
  });
});

describe('looksUpThrough', () => {
  const append = (parent: Node, tag = 'div') => parent.appendChild(document.createElement(tag));

  it('follows the parents, the hosts of the shadow roots and the owners given', () => {
    const element = append(document.body);
    const inside = append(append(element).attachShadow({ mode: 'closed' }));
    const holder = append(document.body);
    const shown = append(holder);
    expect(looksUpThrough(element, element)).toBe(true);
    expect(looksUpThrough(inside, element)).toBe(true);
    expect(looksUpThrough(shown, element)).toBe(false);

    lookUpFrom(holder, inside);
    expect(looksUpThrough(shown, element)).toBe(true);
    expect(looksUpThrough(document.body, element)).toBe(false);
  });

  it('is not misled by the control of a form named after the property of the parent', () => {
    const element = append(document.body);
    const form = append(element, 'form');
    const input = append(form, 'input');
    Object.defineProperty(form, 'parentNode', { configurable: true, value: input });
    expect(looksUpThrough(input, element)).toBe(true);
  });
});
