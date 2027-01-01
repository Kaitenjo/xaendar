import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { rovingFocusHarness } from '@xaendar/directives/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { OptionsListComponent } from './options-list.xd.component';

describe('OptionsListComponent', () => {
  afterEach(() => destroyFixtures());

  it('chooses the option the keys focus', async () => {
    const fixture = createFixture(OptionsListComponent);
    await fixture.whenStable();
    const options = rovingFocusHarness(fixture.query<HTMLElement>('[role=listbox]')!);

    await options.press('arrowdown');
    expect(options.active()?.textContent?.trim()).toBe('Seat 2');
    expect(options.active()?.getAttribute('aria-selected')).toBe('true');
    expect(fixture.query('p')!.textContent).toBe('Seat chosen: 2');
  });
});
