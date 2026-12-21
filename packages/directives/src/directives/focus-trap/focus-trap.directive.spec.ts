// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const core = await import('@xaendar/core');
const { _resolveDirective, _setInput, CustomDirective } = core;
const { FocusTrapDirective } = await import('./focus-trap.directive');

/**
 * Lets the effects scheduled by a change run.
 */
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

/**
 * The listeners the directive declares, called as the runtime does.
 */
type Listeners = { _keep(event: KeyboardEvent): void, _bringBack(event: FocusEvent): void };

/**
 * Applies the directive to a container of the body holding the HTML given, after a button holding the focus.
 */
function apply(html: string) {
  const opener = document.body.appendChild(document.createElement('button'));
  opener.focus();
  const element = document.body.appendChild(document.createElement('div'));
  element.innerHTML = html;
  const directive = new FocusTrapDirective();
  directive[core._SET_DIRECTIVE_ELEMENT] = element;
  return { opener, element, directive, listeners: directive as unknown as Listeners };
}

describe('FocusTrapDirective', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('is the custom directive of the selector focusTrap', () => {
    expect(_resolveDirective({ selector: 'focusTrap' }, CustomDirective, undefined)).toBe(FocusTrapDirective);
  });

  it('keeps the focus once rendered while active, and gives it back when deactivated or destroyed', async () => {
    const { opener, element, directive, listeners } = apply('<button id="a">a</button><button id="b">b</button>');
    listeners._keep(new KeyboardEvent('keydown', { key: 'Tab' }));
    listeners._bringBack(new FocusEvent('focusin'));

    directive.afterRender();
    await flush();
    expect(document.activeElement?.id).toBe('a');

    (element.lastElementChild as HTMLElement).focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    listeners._keep(tab);
    expect(document.activeElement?.id).toBe('a');

    opener.focus();
    const focusIn = new FocusEvent('focusin', { composed: true });
    opener.addEventListener('focusin', () => listeners._bringBack(focusIn), { once: true });
    opener.dispatchEvent(focusIn);
    expect(document.activeElement?.id).toBe('a');

    _setInput(undefined as never, directive, { name: 'active', value: false } as never);
    await flush();
    expect(document.activeElement).toBe(opener);

    _setInput(undefined as never, directive, { name: 'active', value: true } as never);
    await flush();
    expect(document.activeElement?.id).toBe('a');

    directive.onDestroy();
    directive.onDestroy();
    expect(document.activeElement).toBe(opener);
  });

  it('is deactivated while the component holding it is out of the document, giving the focus back, and activated again once inserted again', async () => {
    const { opener, directive } = apply('<button id="a">a</button>');
    directive.onDisconnect();
    directive.onConnect();

    directive.afterRender();
    await flush();
    expect(document.activeElement?.id).toBe('a');

    directive.onDisconnect();
    expect(document.activeElement).toBe(opener);
    directive.onConnect();
    await flush();
    expect(document.activeElement?.id).toBe('a');

    _setInput(undefined as never, directive, { name: 'active', value: false } as never);
    await flush();
    directive.onDisconnect();
    directive.onConnect();
    await flush();
    expect(document.activeElement).toBe(opener);
    directive.onDestroy();
  });
});
