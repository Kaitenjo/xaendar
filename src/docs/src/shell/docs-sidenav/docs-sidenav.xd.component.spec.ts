import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { NAV } from '../../core/routes/routes';
import { startDocs, stopDocs, type DocsRoot } from '../../testing/docs-root';
import { DocsSidenavComponent } from './docs-sidenav.xd.component';

// the texts are loaded by the guards of the routes, and reading them before that throws: the root starts the router
let docs: DocsRoot;
beforeAll(async () => {
  docs = await startDocs();
});

afterAll(() => stopDocs(docs));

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

  it('marks the link of the page displayed, and it alone, as the current page', async () => {
    const root = createFixture(DocsSidenavComponent).element.shadowRoot!;
    const current = (): string[] => [...root.querySelectorAll('[aria-current]')].map(link => `${link.getAttribute('href')} ${link.getAttribute('aria-current')}`);
    await docs.router.navigate('installation');
    await new Promise(resolve => setTimeout(resolve));
    expect(current()).toEqual(['/en/installation page']);

    // A page of a group, in the column of the pages
    await docs.router.navigate('essentials/signals');
    await new Promise(resolve => setTimeout(resolve));
    expect(current()).toEqual(['/en/essentials/signals page']);
  });
});
