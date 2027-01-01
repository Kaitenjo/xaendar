import { activeElement, createFixture, destroyFixtures, focus, installFakeElementInternals, press, typeText } from '@xaendar/core/testing';
import { focusTrapHarness } from '@xaendar/directives/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { FocusTrapPanelComponent } from './focus-trap-panel.xd.component';

// happy-dom has no ElementInternals, where <ex-button> keeps its role
installFakeElementInternals();

describe('FocusTrapPanelComponent', () => {
  afterEach(() => destroyFixtures());

  it('keeps the focus in the panel, and gives it back to the button opening it', async () => {
    const fixture = createFixture(FocusTrapPanelComponent);
    const opener = fixture.query<HTMLElement>('ex-button')!;
    focus(opener);
    opener.click();
    await fixture.whenStable();

    // Resolves once the trap focused its first element: the <input> <ex-focus-field> renders in its shadow root
    const trap = await focusTrapHarness(fixture.query('[role=dialog]')!);
    const [field, save, cancel] = trap.tabbables();
    expect(field).toBe(fixture.query('ex-focus-field')!.shadowRoot!.querySelector('input'));
    expect(activeElement()).toBe(field);

    expect(await trap.tab()).toBe(save);
    expect(await trap.tab()).toBe(cancel);
    // Tab from the last element goes round to the first one, Shift+Tab from the first one to the last one
    expect(await trap.tab()).toBe(field);
    expect(await trap.shiftTab()).toBe(cancel);
    // A focus moving outside is brought back
    expect(await trap.focusOutside(opener)).toBe(field);

    press('escape');
    await fixture.whenStable();
    expect(fixture.query('[role=dialog]')).toBeNull();
    expect(activeElement()).toBe(opener);
  });

  it('saves the name written, then gives the focus back to the button opening the panel', async () => {
    const fixture = createFixture(FocusTrapPanelComponent);
    const opener = fixture.query<HTMLElement>('ex-button')!;
    focus(opener);
    opener.click();
    await fixture.whenStable();

    const trap = await focusTrapHarness(fixture.query('[role=dialog]')!);
    const [field, save] = trap.tabbables();
    typeText(field as HTMLInputElement, 'Grace', { replace: true });
    await trap.tab();
    // <ex-button> clicks itself on Enter, as a native button does
    press('enter', save);
    await fixture.whenStable();

    expect(fixture.query('.controls span')!.textContent).toBe('Name: Grace');
    expect(activeElement()).toBe(opener);
  });
});
