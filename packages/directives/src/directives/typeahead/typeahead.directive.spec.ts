// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const core = await import('@xaendar/core');
const { _resolveDirective, CustomDirective } = core;
const { RovingFocus } = await import('../../models/roving-focus/roving-focus.model');
const { TypeaheadDirective } = await import('./typeahead.directive');

/**
 * Presses a key on an element of a menu the directive is applied to, whose listener is called as the runtime does.
 */
function press(menu: HTMLElement, directive: InstanceType<typeof TypeaheadDirective>, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  menu.addEventListener('keydown', () => (directive as unknown as { _search(event: Event): void })._search(event), { capture: true, once: true });
  menu.children[0].dispatchEvent(event);
  return event;
}

describe('TypeaheadDirective', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('is the custom directive of the selector typeahead', () => {
    expect(_resolveDirective({ selector: 'typeahead' }, CustomDirective, undefined)).toBe(TypeaheadDirective);
  });

  it('moves the focus among the items of the group of its element, and asks for one', () => {
    const menu = document.body.appendChild(document.createElement('div'));
    menu.innerHTML = '<button role="menuitem">Copy</button><button role="menuitem">Undo</button>';
    const directive = new TypeaheadDirective();
    directive[core._SET_DIRECTIVE_ELEMENT] = menu;

    expect(press(menu, directive, 'Enter').defaultPrevented).toBe(false);
    expect(() => (directive as unknown as { _search(event: Event): void })._search(Object.assign(new KeyboardEvent('keydown', { key: 'u' }), { composedPath: () => [menu] })))
      .toThrow('@@typeahead needs @@rovingFocus on the same element');

    const group = new RovingFocus(menu, { items: '[role="menuitem"]', orientation: 'vertical', wrap: true });
    expect(press(menu, directive, 'u').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(menu.children[1]);
    expect(group.active).toBe(menu.children[1]);
    group.destroy();
  });
});
