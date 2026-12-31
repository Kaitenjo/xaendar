import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const { _hasTemplate } = await import('@xaendar/core');
const { _defineServerRender, _getServerRender } = await import('./server-render-registry.util');

describe('server render registry', () => {
  it('returns what the server renders exactly a class with', () => {
    class Card { }
    class SpecialCard extends Card { }
    const render = () => undefined;

    _defineServerRender(Card, render, ':host{}');

    expect(_getServerRender(Card)).toEqual({ render, css: ':host{}' });
    expect(_getServerRender(SpecialCard)).toBeUndefined();
    // Core knows the class has a template, which a customized built-in element attaches its shadow root for
    expect(_hasTemplate(Card)).toBe(true);
    expect(_hasTemplate(SpecialCard)).toBe(false);
  });

  it('joins the CSS of several stylesheets in their order, leaving out the empty ones, and keeps none without rules', () => {
    class Layered { }
    class Bare { }
    const render = () => undefined;

    _defineServerRender(Layered, render, ['a{}', undefined, 'b{}']);
    _defineServerRender(Bare, render, [undefined]);

    expect(_getServerRender(Layered)).toEqual({ render, css: 'a{}\nb{}' });
    expect(_getServerRender(Bare)).toEqual({ render });
  });

  it('keeps the CSS ready to be written in a <style>, whose end tag it cannot hold', () => {
    class Styled { }

    _defineServerRender(Styled, () => undefined, 'a::before{content:"</style>"}');

    expect(_getServerRender(Styled)?.css).toBe('a::before{content:"<\\/style>"}');
  });

  it('keeps the files the browser hydrates the component with', () => {
    class Page { }
    const render = () => undefined;

    _defineServerRender(Page, render, undefined, ['/page.js']);

    expect(_getServerRender(Page)).toEqual({ render, modules: ['/page.js'] });
  });
});
