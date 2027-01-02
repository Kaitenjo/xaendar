import type { FakeElementInternals } from '@xaendar/core/testing';
import { createFixture, destroyFixtures, getDirective, installFakeElementInternals, press } from '@xaendar/core/testing';
import { FormAssociatedDirective } from '@xaendar/forms';
import { formHarness } from '@xaendar/forms/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TextFormComponent } from './text-form.xd.component';

/**
 * Mounts the example, with the harnesses of its form and of the email, and the native field of each component.
 */
function mount() {
  const fixture = createFixture(TextFormComponent);
  const form = formHarness(fixture.query<HTMLFormElement>('form')!);
  const inputs = fixture.queryAll('ex-text-field').map(field => field.shadowRoot!.querySelector('input')!);
  return { fixture, form, email: form.field('email'), inputs };
}

describe('TextFormComponent', () => {
  let internals: Disposable;
  // Installed before the fields attach their internals, disposed of after each test
  beforeEach(() => {
    internals = installFakeElementInternals();
  });

  afterEach(() => {
    destroyFixtures();
    internals[Symbol.dispose]();
  });

  it('shows the error of the email in the field, and describes it with it, once the user leaves it', async () => {
    const { email, inputs: [input] } = mount();
    const shown = () => [input.getAttribute('aria-invalid'), input.getAttribute('aria-description'), email.element.shadowRoot!.querySelector('p')?.textContent];
    await email.focus();
    expect(shown()).toEqual(['true', null, undefined]);

    await email.blur();
    expect(shown()).toEqual(['true', 'Type an email.', 'Type an email.']);

    await email.type('ada@example.com');
    expect(shown()).toEqual([null, null, undefined]);
  });

  it('names the field with no label in the page by its aria-label', () => {
    const { inputs } = mount();

    expect(inputs.map(input => input.getAttribute('aria-label'))).toEqual([null, 'Message']);
  });

  it('gives the form the text typed, and empties the native field when the form is reset', async () => {
    const { form, email, inputs: [input] } = mount();
    const fake = getDirective(email.element, FormAssociatedDirective)!.internals as FakeElementInternals;
    await email.type('ada@example.com');
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect([fake.formValue, form.valid()]).toEqual(['ada@example.com', true]);

    await form.reset();

    expect([input.value, fake.formValue]).toEqual(['', '']);
  });

  it('sends the form once the email is valid', async () => {
    const { fixture, form, email } = mount();
    expect(await form.submit()).toBeNull();

    await email.type('ada@example.com');

    expect(await form.submit()).not.toBeNull();
    await fixture.whenStable();
    expect(fixture.query('.sent')).not.toBeNull();
  });

  it('sends the form on Enter in a field', async () => {
    const { fixture, email, inputs: [input] } = mount();
    await email.type('ada@example.com');

    press('enter', input);
    await fixture.whenStable();

    expect(fixture.query('.sent')).not.toBeNull();
  });
});
