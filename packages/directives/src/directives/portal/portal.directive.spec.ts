// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const core = await import('@xaendar/core');
const { _resolveDirective, _setInput, CustomDirective } = core;
const { PortalDirective } = await import('./portal.directive');

/**
 * Lets the effects scheduled by a change run.
 */
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

/**
 * Applies the directive to an element of the body, with the target given, as a template does.
 */
function apply(target?: unknown) {
  const element = document.body.appendChild(document.createElement('aside'));
  const directive = new PortalDirective();
  directive[core._SET_DIRECTIVE_ELEMENT] = element;
  if (target !== undefined) {
    _setInput(undefined as never, directive, { name: 'target', value: target } as never);
  }

  return { element, directive };
}

describe('PortalDirective', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('is the custom directive of the selector portal', () => {
    expect(_resolveDirective({ selector: 'portal' }, CustomDirective, undefined)).toBe(PortalDirective);
  });

  it('moves its element into a holder at the end of the target once rendered, follows the target and removes it when destroyed', async () => {
    const first = document.body.appendChild(document.createElement('section'));
    const second = document.body.appendChild(document.createElement('section'));
    second.id = 'second';
    const { element, directive } = apply(first);

    directive.afterRender();
    await flush();
    const holder = element.getRootNode() as ShadowRoot;
    expect(holder.host.parentNode).toBe(first);

    _setInput(undefined as never, directive, { name: 'target', value: '#second' } as never);
    await flush();
    expect(holder.host.parentNode).toBe(second);

    directive.onDestroy();
    directive.onDestroy();
    expect(second.childNodes).toHaveLength(0);
  });

  it('puts its element back in its place when destroyed while its template still renders it, as a conditional binding stops applying it', async () => {
    const { element, directive } = apply();
    const after = document.body.appendChild(document.createElement('footer'));

    directive.afterRender();
    await flush();
    expect(document.body.lastElementChild!.localName).toBe('xd-portal');
    directive.onDestroy();

    expect([...document.body.childNodes]).toEqual([element, after]);
  });

  it('moves its element into the body by default', async () => {
    const { element, directive } = apply();

    directive.afterRender();
    await flush();

    expect((element.getRootNode() as ShadowRoot).host.parentNode).toBe(document.body);
  });

  it('moves its element into the body while the target is null, an element not there yet, then into the element given', async () => {
    const { element, directive } = apply(null);

    directive.afterRender();
    await flush();
    const holder = (element.getRootNode() as ShadowRoot).host;
    expect(holder.parentNode).toBe(document.body);

    const overlays = document.body.appendChild(document.createElement('section'));
    _setInput(undefined as never, directive, { name: 'target', value: overlays } as never);
    await flush();
    expect(holder.parentNode).toBe(overlays);

    _setInput(undefined as never, directive, { name: 'target', value: null } as never);
    await flush();
    expect(holder.parentNode).toBe(document.body);
  });
});
