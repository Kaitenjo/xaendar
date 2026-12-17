// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { provideRouter, Router } from '@xaendar/router';
import { installFakeNavigation } from '@xaendar/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

// The namespace keeps the type of the symbol, which destructuring widens
const core = await import('@xaendar/core');
const { _applyHostAttributes, _resolveDirective, _setInput, CustomDirective } = core;
const { RouterLinkDirective } = await import('./router-link.directive');

/**
 * A page of the routes.
 */
class Page extends HTMLElement {}
customElements.define('link-directive-page', Page);

let navigation: Disposable;

/**
 * Applies the directive to a connected element of a tag, binding its inputs, and writes its host attributes as the
 * server does.
 */
function apply(tag: string, inputs: Record<string, unknown>): { element: HTMLElement, directive: InstanceType<typeof RouterLinkDirective> } {
  const element = document.createElement(tag);
  document.body.append(element);
  const directive = new RouterLinkDirective();
  directive[core._SET_DIRECTIVE_ELEMENT] = element;
  for (const [name, value] of Object.entries(inputs)) {
    _setInput(undefined as never, directive, { name, value } as never);
  }
  directive.onInit();
  _applyHostAttributes(directive, element);
  return { element, directive };
}

beforeEach(async () => {
  navigation = installFakeNavigation(new URL('/users/42', location.origin).href);
  await provideRoot(provideRouter([{ path: 'users', component: Page, children: [{ path: ':id', component: Page }] }, { path: 'about', component: Page }]));
});

afterEach(() => {
  document.body.replaceChildren();
  disposeProviders(document);
  resetRoot();
  navigation[Symbol.dispose]();
  vi.restoreAllMocks();
});

describe('RouterLinkDirective', () => {
  it('is the custom directive of the selector routerLink', () => {
    expect(_resolveDirective({ selector: 'routerLink' }, CustomDirective, undefined)).toBe(RouterLinkDirective);
  });

  it('writes the href of a link, its active classes and aria-current, with the router of its element', () => {
    const { element } = apply('a', { to: '/users/42', query: { tab: 'posts' }, activeClass: 'active' });
    expect(element.getAttribute('href')).toBe('/users/42?tab=posts');
    expect(element.className).toBe('active');
    expect(element.getAttribute('aria-current')).toBe('page');
    expect(element.hasAttribute('role')).toBe(false);
    expect(element.hasAttribute('tabindex')).toBe(false);

    const other = apply('a', { to: '/about', activeClass: 'active' }).element;
    expect(other.getAttribute('href')).toBe('/about');
    expect(other.className).toBe('');
    expect(other.hasAttribute('aria-current')).toBe(false);
  });

  it('gives an element that is no link the role of a link and a tabindex', () => {
    const { element } = apply('span', { to: '/about' });
    expect(element.getAttribute('role')).toBe('link');
    expect(element.getAttribute('tabindex')).toBe('0');
    expect(element.hasAttribute('href')).toBe(false);
  });

  it('follows its clicks, its middle clicks and its Enter through the link', () => {
    const navigate = vi.spyOn(inject(document, Router), 'navigate').mockResolvedValue('done');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { directive } = apply('span', { to: '/about', replace: true });
    const handlers = directive as unknown as { _onClick(event: MouseEvent): void, _onAuxclick(event: MouseEvent): void, _onKeydown(event: KeyboardEvent): void };
    handlers._onClick(new MouseEvent('click'));
    handlers._onAuxclick(new MouseEvent('auxclick', { button: 1 }));
    handlers._onKeydown(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(open).toHaveBeenCalledExactlyOnceWith('/about', '_blank', 'noopener');
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith('/about', expect.objectContaining({ replace: true }));
  });
});
