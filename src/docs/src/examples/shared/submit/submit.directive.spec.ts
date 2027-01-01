import { createFixture, destroyFixtures, installFakeElementInternals, press } from '@xaendar/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { ShoppingListComponent } from '../../essentials/templates/shopping-list/shopping-list.xd.component';

// happy-dom has no ElementInternals, where <ex-button> keeps its role
installFakeElementInternals();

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

  // The form hears the event with the component as its target: the browser hides what is in a shadow root, happy-dom does not
  it('submits the form on Enter in the field inside a component', () => {
    const { field, submits } = mount();
    const component = document.createElement('div');
    const inner = document.createElement('input');
    component.attachShadow({ mode: 'open' }).append(inner);
    field.form!.append(component);

    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, composed: true });
    Object.defineProperty(event, 'target', { value: component });
    inner.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(submits()).toBe(1);
  });

  // An Android keyboard sends it with the last word still being composed
  it('submits the form on an Enter pressed during a composition which the input method does not take', () => {
    const { field, submits } = mount();

    key(field, 'keydown', { keyCode: 13, isComposing: true });
    expect(submits()).toBe(1);
  });

  it('leaves alone the Enter confirming a composition, the other keys and the keys pressed out of a field', () => {
    const { field, button, submits } = mount();

    expect(key(field, 'keydown', { keyCode: 229 }).defaultPrevented).toBe(false);
    expect(press('a', field).defaultPrevented).toBe(false);
    expect(key(button, 'keydown').defaultPrevented).toBe(false);
    expect(submits()).toBe(0);

    // The button clicks itself on the keyup of Enter
    key(button, 'keyup');
    expect(submits()).toBe(1);
  });
});
