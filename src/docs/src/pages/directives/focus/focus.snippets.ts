import type { SourceFile } from '../../../core/sources/source-files.utils';
import rovingFocusSpecCode from '../../../examples/directives/focus/focus-tabs/focus-tabs.xd.component.spec.ts?raw';

/**
 * The snippet `focus-tabs.xd.component.spec.ts`, shown by the page directives/focus and by the Testing guide: the spec
 * of the tabs of the page, read from the example, whose specs run it, through `rovingFocusHarness`.
 */
export const ROVING_FOCUS_SPEC: SourceFile = { name: 'focus-tabs.xd.component.spec.ts', lang: 'ts', code: rovingFocusSpecCode };

/**
 * The snippet `confirm.xd.component.spec.ts`, shown by the page directives/focus and by the Testing guide: a dialog
 * holding `@@focusTrap` tested through `focusTrapHarness`.
 */
export const FOCUS_TRAP_SPEC: SourceFile = {
  name: 'confirm.xd.component.spec.ts',
  lang: 'ts',
  code: `import { activeElement, createFixture, destroyFixtures, focus, press } from '@xaendar/core/testing';
import { focusTrapHarness } from '@xaendar/directives/testing';
import { afterEach, expect, it } from 'vitest';
import { ConfirmComponent } from './confirm.xd.component';

afterEach(() => destroyFixtures());

it('keeps the focus in the dialog, and gives it back to the button opening it', async () => {
  const fixture = createFixture(ConfirmComponent);
  // The template holds <button (click)="open.set(true)">Delete</button>, then, while open(), a
  // <div role="dialog" @@focusTrap (keydown.escape)="open.set(false)"> holding a field and two buttons
  const opener = fixture.query<HTMLButtonElement>('button')!;
  focus(opener);
  opener.click();
  await fixture.whenStable();

  // Resolves once the trap focused its first element
  const trap = await focusTrapHarness(fixture.query('[role=dialog]')!);
  const [reason, confirm, cancel] = trap.tabbables();
  expect(activeElement()).toBe(reason);

  expect(await trap.tab()).toBe(confirm);
  expect(await trap.shiftTab()).toBe(reason);
  // Shift+Tab from the first element goes round to the last one
  expect(await trap.shiftTab()).toBe(cancel);
  // A focus moving outside is brought back
  expect(await trap.focusOutside(opener)).toBe(reason);

  press('escape');
  await fixture.whenStable();
  expect(activeElement()).toBe(opener);
});`
};
