import { createFixture, destroyFixtures, whenStable } from '@xaendar/core/testing';
import { formHarness } from '@xaendar/forms/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NicknameFieldComponent } from './nickname-field.xd.component';

describe('NicknameFieldComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(() => {
    vi.useRealTimers();
    destroyFixtures();
  });

  it('asks the server for a nickname long enough, and sends it only once it is free', async () => {
    const fixture = createFixture(NicknameFieldComponent);
    const form = formHarness(fixture.query<HTMLFormElement>('form')!);
    const field = form.field('nickname');
    const answered = async () => {
      await vi.advanceTimersByTimeAsync(1000);
      await whenStable();
    };

    await field.type('al');
    await answered();
    expect(field.errorNames()).toEqual(['tooShort']);

    await field.type('an');
    expect(field.errorNames()).toEqual(['pending']);
    expect(await form.submit()).toBeNull();
    await answered();
    expect(field.errorNames()).toEqual(['taken']);

    await field.type('a');
    await answered();
    expect([field.errorNames(), fixture.query('[role="status"]')!.textContent?.trim()]).toEqual([[], 'This nickname is free.']);
    await form.submit();
    expect(fixture.query('.chosen')!.textContent).toBe('You are alana.');
  });
});
