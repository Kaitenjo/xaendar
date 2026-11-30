// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const core = await import('@xaendar/core');
const { _resolveDirective, _setInput, CustomDirective } = core;
const { RovingFocusDirective } = await import('./roving-focus.directive');

/**
 * Lets the effects scheduled by a change run.
 */
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

/**
 * Applies the directive to a container of the body holding the HTML given, as a template does.
 */
function apply(html: string) {
  const element = document.body.appendChild(document.createElement('div'));
  element.innerHTML = html;
  const directive = new RovingFocusDirective();
  directive[core._SET_DIRECTIVE_ELEMENT] = element;
  return { element, directive };
}

/**
 * Calls the listener the directive declares for the host element, as the runtime does.
 */
const handle = (directive: InstanceType<typeof RovingFocusDirective>, event: Event) => (directive as unknown as { _handle(event: Event): void })._handle(event);

describe('RovingFocusDirective', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('is the custom directive of the selector rovingFocus', () => {
    expect(_resolveDirective({ selector: 'rovingFocus' }, CustomDirective, undefined)).toBe(RovingFocusDirective);
  });

  it('manages the items once rendered, follows its inputs, moves the focus with the keys, and does nothing before rendering', async () => {
    const { element, directive } = apply('<button role="tab">a</button><button role="tab">b</button><li>c</li>');
    const [first, second, third] = element.children as unknown as HTMLElement[];
    handle(directive, new KeyboardEvent('keydown', { key: 'ArrowRight' }));

    directive.afterRender();
    expect([first.tabIndex, second.tabIndex]).toEqual([0, -1]);

    _setInput(undefined as never, directive, { name: 'orientation', value: 'horizontal' } as never);
    await flush();
    first.focus();
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true });
    Object.defineProperty(event, 'target', { value: first });
    handle(directive, event);
    expect(document.activeElement).toBe(second);

    _setInput(undefined as never, directive, { name: 'items', value: 'li' } as never);
    await flush();
    expect(third.tabIndex).toBe(0);

    directive.onDestroy();
    directive.onDestroy();
  });
});
