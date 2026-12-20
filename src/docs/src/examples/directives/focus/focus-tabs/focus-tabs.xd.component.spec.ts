import { activeElement, createFixture, destroyFixtures } from '@xaendar/core/testing';
import { rovingFocusHarness } from '@xaendar/directives/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { FocusTabsComponent } from './focus-tabs.xd.component';

describe('FocusTabsComponent', () => {
  afterEach(() => destroyFixtures());

  it('is a single stop of the Tab key, on the selected tab', async () => {
    const fixture = createFixture(FocusTabsComponent);
    // The group writes the tabindex once the @for rendered the tabs
    await fixture.whenStable();
    const tabs = rovingFocusHarness(fixture.query('[role=tablist]')!);

    expect(tabs.items().map(tab => tab.textContent!.trim())).toEqual(['Overview', 'Pricing', 'Reviews', 'Support']);
    expect(tabs.tabStops()).toEqual([tabs.items()[0]]);
  });

  it('moves the focus with the arrows, selecting the tab focused', async () => {
    const fixture = createFixture(FocusTabsComponent);
    await fixture.whenStable();
    const tabs = rovingFocusHarness(fixture.query('[role=tablist]')!);

    // The focus is outside the group: the harness focuses the active tab first, as the Tab key would
    const event = await tabs.press('arrowright');

    expect(event.defaultPrevented).toBe(true);
    expect(activeElement()).toBe(tabs.items()[1]);
    expect(tabs.active()).toBe(tabs.items()[1]);
    expect(fixture.query('[role=tabpanel]')!.textContent!.trim()).toBe('Three plans, billed monthly.');

    await tabs.press('end');
    expect(tabs.active()).toBe(tabs.items()[3]);
    // From the last tab, the arrow goes round to the first one
    await tabs.press('arrowright');
    expect(tabs.active()).toBe(tabs.items()[0]);
  });
});
