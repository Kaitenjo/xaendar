import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { rovingFocusHarness } from '@xaendar/directives/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { EditMenuComponent } from './edit-menu.xd.component';

describe('EditMenuComponent', () => {
  afterEach(() => destroyFixtures());

  it('goes through the commands starting with the letter typed', async () => {
    const fixture = createFixture(EditMenuComponent);
    await fixture.whenStable();
    const menu = rovingFocusHarness(fixture.query<HTMLElement>('[role=menu]')!);

    await menu.press('c');
    expect(menu.active()?.textContent?.trim()).toBe('Cut');
    await menu.press('c');
    expect(menu.active()?.textContent?.trim()).toBe('Copy');
  });
});
