// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

// The namespace keeps the type of the symbol, which destructuring widens
const core = await import('@xaendar/core');
const { _applyHostAttributes, _resolveDirective, _setInput, CustomDirective } = core;
const { SharedElementDirective } = await import('./shared-element.directive');

/**
 * Applies the directive to an element in two shadow roots, with the name given, writing its attributes as the server
 * does.
 */
function apply(name: unknown) {
  const outer = document.body.appendChild(document.createElement('section')).attachShadow({ mode: 'open' });
  const host = outer.appendChild(document.createElement('section'));
  const element = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('img'));
  element.setAttribute('part', 'photo');
  const directive = new SharedElementDirective();
  directive[core._SET_DIRECTIVE_ELEMENT] = element;
  _setInput(undefined as never, directive, { name: 'name', value: name } as never);
  _applyHostAttributes(directive, element);
  return { directive, element, host };
}

describe('SharedElementDirective', () => {
  beforeEach(() => {
    document.adoptedStyleSheets = [];
  });

  it('is the custom directive of the selector sharedElement', () => {
    expect(_resolveDirective({ selector: 'sharedElement' }, CustomDirective, undefined)).toBe(SharedElementDirective);
  });

  it('gives the element the part and the name the stylesheet of the document reads, keeping its parts', () => {
    const { element } = apply('photo 3');

    expect(element.getAttribute('part')!.split(' ').sort()).toEqual(['photo', 'xd-shared-element']);
    expect(element.getAttribute('style')).toContain('--xd-shared-element: photo\\20 3');
  });

  it('gives nothing without a name', () => {
    const { element } = apply(null);

    expect(element.getAttribute('part')).toBe('photo');
    expect(element.getAttribute('style') ?? '').toBe('');
  });

  it('exposes the element once rendered, and again when its component is inserted elsewhere', async () => {
    const { directive, host } = apply('photo');

    directive.afterRender();
    expect(host.hasAttribute('exportparts')).toBe(false);
    await Promise.resolve();
    expect(host.getAttribute('exportparts')).toBe('xd-shared-element');
    expect(document.adoptedStyleSheets).toHaveLength(1);

    host.removeAttribute('exportparts');
    directive.onConnect();
    await Promise.resolve();
    expect(host.getAttribute('exportparts')).toBe('xd-shared-element');
  });

  it('frees the name as it stops', () => {
    const { directive, element } = apply('photo');

    directive.onDestroy();

    expect(element.style.getPropertyValue('--xd-shared-element')).toBe('');
  });
});
