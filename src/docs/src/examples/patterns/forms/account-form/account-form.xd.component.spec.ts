import { createFixture, destroyFixtures, typeText, whenStable } from '@xaendar/core/testing';
import { formHarness } from '@xaendar/forms/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountFormComponent } from './account-form.xd.component';

/**
 * Mounts the example, with what reads it.
 */
function mount() {
  const fixture = createFixture(AccountFormComponent);
  const errors = () => fixture.queryAll('.error').map(error => error.textContent);
  return { component: fixture.element, form: formHarness(fixture.query<HTMLFormElement>('form')!), errors, alert: fixture.query('[role="alert"]')! };
}

describe('AccountFormComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
  });

  afterEach(() => {
    vi.useRealTimers();
    destroyFixtures();
  });

  /**
   * Lets the server answer.
   */
  async function answered(): Promise<void> {
    await vi.advanceTimersByTimeAsync(700);
    await whenStable();
  }

  it('shows the errors of every field at the submission, sending nothing', async () => {
    const { component, form, errors } = mount();
    expect(await form.submit()).toBeNull();
    expect([errors().length, component.state()!.submitting()]).toEqual([1, false]);
  });

  it('shows the error of the server under its field until it is changed, and is pristine once saved', async () => {
    const { component, form, errors, alert } = mount();
    await form.field('name').type('Ada');
    await form.submit();
    expect(component.state()!.submitting()).toBe(true);
    await answered();
    expect(errors()).toEqual(['This email is already registered.']);

    typeText(form.field('email').element as HTMLInputElement, 'down@example.com', { replace: true });
    await whenStable();
    expect(errors()).toEqual([]);
    await form.submit();
    await answered();
    expect([alert.textContent?.trim(), component.state()!.pristine()]).toEqual(['The server does not answer: nothing was saved.', false]);

    typeText(form.field('email').element as HTMLInputElement, 'grace@example.com', { replace: true });
    await form.submit();
    await answered();
    expect([errors(), component.state()!.pristine()]).toEqual([[], true]);
  });
});
