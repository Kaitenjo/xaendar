import { createFixture, destroyFixtures, press } from '@xaendar/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { ShoppingListComponent } from '../../essentials/templates/shopping-list/shopping-list.xd.component';

/**
 * Mounts the shopping list, whose form holds a single field and an `<ex-button @@exSubmit>`, and counts the
 * submissions of the form.
 */
function mount(): { field: HTMLInputElement; button: HTMLElement; submits: () => number } {
  const root = createFixture(ShoppingListComponent).element.shadowRoot!;
  const form = root.querySelector('form')!;
  let count = 0;
  form.addEventListener('submit', () => count++);
  return { field: form.querySelector('input')!, button: form.querySelector('ex-button')!, submits: () => count };
}

/**
 * Dispatches a single key event on an element, for what `press` of `@xaendar/core/testing` does not send: a
 * composition, a keydown without its keyup.
 */
function key(target: HTMLElement, type: 'keydown' | 'keyup', init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent(type, { key: 'Enter', bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe('SubmitDirective', () => {
  afterEach(() => destroyFixtures());

  // The browser submits a form holding a single field on the keydown of Enter: the keyup would submit it a second time
  it('submits the form once on the keydown of Enter in a field, cancelling the submission of the browser', () => {
    const { field, submits } = mount();

    // press dispatches the keyup too, which submits nothing more
    expect(press('enter', field).defaultPrevented).toBe(true);
    expect(submits()).toBe(1);
  });

  it('cancels without submitting the keydowns of Enter held down', () => {
    const { field, submits } = mount();

    expect(press('enter', field, { repeat: true }).defaultPrevented).toBe(true);
    expect(submits()).toBe(0);
  });

  it('leaves alone a composition, the other keys and the keys pressed out of a field', () => {
    const { field, button, submits } = mount();

    expect(key(field, 'keydown', { isComposing: true }).defaultPrevented).toBe(false);
    expect(press('a', field).defaultPrevented).toBe(false);
    expect(key(button, 'keydown').defaultPrevented).toBe(false);
    expect(submits()).toBe(0);

    // The button clicks itself on the keyup of Enter
    key(button, 'keyup');
    expect(submits()).toBe(1);
  });
});
