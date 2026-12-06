import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { provideRoot, resetRoot } from '@xaendar/di';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { RouterService } from '../../core/router/router.service';
import { NAV } from '../../core/routes/routes';
import { DocsSidenavComponent } from './docs-sidenav.xd.component';

// the texts are loaded at runtime, and reading them before that throws: the root gives a service holding them
beforeAll(async () => {
  const i18n = new I18nService();
  await i18n.load('en');
  provideRoot([{ token: I18nService, value: i18n }, { token: RouterService, value: new RouterService() }]);
});

afterAll(() => resetRoot());

/**
 * Clicks a button of the navigation, then waits for the template to render the change.
 */
async function click(root: ShadowRoot, selector: string): Promise<void> {
  const button = root.querySelector<HTMLButtonElement>(selector);
  button!.focus();
  button!.click();
  await new Promise(resolve => setTimeout(resolve));
}

describe('DocsSidenavComponent', () => {
  afterEach(() => destroyFixtures());

  it('keeps the focus in the navigation when the button holding it is removed', async () => {
    const root = createFixture(DocsSidenavComponent).element.shadowRoot!;
    const section = NAV.find(({ items }) => items.some(item => item.pages))!;
    const group = section.items.find(item => item.pages)!;

    await click(root, `[data-section="${section.key}"]`);
    expect(root.activeElement?.classList.contains('back')).toBe(true);

    await click(root, `[data-group="${group.group}"]`);
    await click(root, '.close');
    expect(root.activeElement?.getAttribute('data-group')).toBe(group.group);

    await click(root, '.back');
    expect(root.activeElement?.getAttribute('data-section')).toBe(section.key);
  });
});
