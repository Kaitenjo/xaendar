// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RenderElement } from '../../types/render-element.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

/**
 * The number of the tags already named, each class being defined once.
 */
let tags = 0;

describe('enableStaleRemoval', () => {
  /** The runtime, loaded again for each test: what writes a style is installed for the whole page. */
  let core: typeof import('../../public-api');
  let removal: typeof import('../stale-keys/stale-keys.util').STALE_REMOVAL;

  beforeEach(async () => {
    vi.resetModules();
    core = await import('../../public-api');
    removal = (await import('../stale-keys/stale-keys.util')).STALE_REMOVAL;
    (await import('./stale-attributes.util')).enableStaleRemoval();
  });

  /**
   * Notes what the server wrote on an element, lets the browser write on it, then removes what nothing wrote again.
   *
   * @returns The element.
   */
  function hydrate(html: string, config: Omit<RenderElement, 'tagName'>, write?: (element: HTMLElement) => void): string {
    const parent = document.createElement('div');
    parent.innerHTML = html;
    const element = parent.firstElementChild as HTMLElement;
    removal.track!(element, { tagName: element.localName, ...config }, core._scope(null, { size: 5, nodes: 5 }));
    write?.(element);
    removal.remove!(element);
    return element.outerHTML;
  }

  /**
   * Registers a directive whose members `@HostAttribute` binds to the given names.
   */
  function defineDirective(selector: string, names: string[]): void {
    const metadata: DecoratorMetadataObject = {};
    for (const name of names) {
      (core.HostAttribute(name) as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name, static: false, metadata, access: { get: () => null } });
    }

    const Directive = class extends core.CustomDirective { };
    Object.defineProperty(Directive, Symbol.for('Symbol.metadata'), { value: metadata });
    core._defineDirective(selector, Directive);
  }

  it('removes the style a branch had from a directive the page never loaded, no binding of the page writing one', () => {
    const branches = [{ condition: null, directives: [{ selector: 'unknown' }] }] as never;
    expect(hydrate('<p style="color: red; margin: 1px" class="a" part="b" id="c"></p>', { conditionalBindings: [{ branches }] })).toBe('<p class="" part="" id="c"></p>');
  });

  it('removes the names bound one by one nothing writes again, a shorthand with its longhands, and keeps the others', () => {
    const html = hydrate('<p class="base on" style="margin: 1px; width: 2px; --gap: 1px; color: red" part="x y"></p>', {
      attributes: [
        { name: 'class', keys: ['on'], values: [() => false], setter: core._setExpressionStyling },
        { name: 'part', keys: ['x'], values: [() => false], setter: core._setExpressionStyling },
        { name: 'style', properties: core._STYLE_PROPERTIES, keys: ['margin', '--gap', 'width'], values: [() => null, () => null, () => '3px'], setter: core._setExpressionStyling }
      ]
    }, element => core._setExpressionStyling(core._scope(null, { size: 5, nodes: 5 }), element, { name: 'style', properties: core._STYLE_PROPERTIES, keys: ['width'], values: [() => '3px'], setter: core._setExpressionStyling }));
    expect(html).toBe('<p class="base" style="width: 3px; color: red;" part="y"></p>');
  });

  it('removes every name of a string that may change, and what the directives of the branches gave', () => {
    defineDirective('tone', ['role', 'class.quiet']);
    const nested = [{ branches: [{ condition: () => true, attributes: [{ name: 'part', string: () => 'x', setter: core._setExpressionStyling }], directives: [{ selector: 'tone' }] }] }];
    expect(hydrate('<p class="old" part="x" role="note" title="t" lang="en"></p>', {
      attributes: [{ name: 'title', value: () => null, setter: core._setExpressionAttribute, shared: true }],
      shared: ['title'],
      conditionalBindings: [{ branches: [{ condition: () => true, conditionalBindings: nested }] }] as never
    })).toBe('<p class="" part="" lang="en"></p>');
  });

  it('keeps the names of an element of another library, and everything on a component waiting for its trigger with directives', () => {
    const tag = `x-stale-${tags++}`;
    const attributes: RenderElement['attributes'] = [{ name: 'class', string: () => 'x', setter: core._setExpressionStyling }];
    customElements.define(tag, class extends HTMLElement { });
    expect(hydrate(`<${tag} class="hydrated"></${tag}>`, { attributes })).toBe(`<${tag} class="hydrated"></${tag}>`);
    expect(hydrate('<p class="a" data-xd-hydrate="idle"></p>', { attributes, directives: [] })).toBe('<p class="a" data-xd-hydrate="idle"></p>');
    expect(hydrate('<p class="a"></p>', {})).toBe('<p class="a"></p>');
    expect(hydrate('<p></p>', { attributes })).toBe('<p></p>');
  });
});
