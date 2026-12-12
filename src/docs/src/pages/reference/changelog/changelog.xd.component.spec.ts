import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { provideRoot, resetRoot } from '@xaendar/di';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../../core/i18n/i18n.service';
import { RouterService } from '../../../core/router/router.service';
import { ReferenceChangelogPage } from './changelog.xd.component';

/**
 * The releases the page reads in place of the ones of `changelog.json`.
 */
const changelog = vi.hoisted(() => ({
  releases: [] as Array<{ version: string, date: string, changes: Array<{ type: string, packages: string[], en: string, it: string }> }>
}));

vi.mock('./changelog.json', () => ({ default: changelog }));

// the texts are loaded at runtime, and reading them before that throws: the root gives a service holding them
beforeAll(async () => {
  const i18n = new I18nService();
  await i18n.load('en');
  provideRoot([{ token: I18nService, value: i18n }, { token: RouterService, value: new RouterService() }]);
});

afterAll(() => resetRoot());

describe('ReferenceChangelogPage', () => {
  afterEach(() => {
    destroyFixtures();
    changelog.releases.length = 0;
  });

  it('tells that no release is listed yet', async () => {
    const fixture = createFixture(ReferenceChangelogPage);
    await fixture.whenStable();
    const root = fixture.element.shadowRoot!;

    expect(root.querySelector('h1')!.textContent.trim()).toBe('Changelog');
    expect(root.querySelector('h2')).toBeNull();
    expect(root.textContent).toContain('No release is listed yet.');
  });

  it('lists the changes of each release by kind, the kinds without changes left out, naming their packages', async () => {
    // In place: the page reads the array the module gave it once
    changelog.releases.push(
      {
        version: '1.6.0',
        date: '2026-12-13',
        changes: [
          { type: 'breaking', packages: ['core', 'claude-plugin'], en: 'A <code>clonable</code> shadow root throws.', it: 'Uno shadow root <code>clonable</code> lancia.' },
          { type: 'fix', packages: ['vscode-client'], en: 'Fixed.', it: 'Corretto.' }
        ]
      },
      { version: '1.5.2', date: '2026-11-30', changes: [{ type: 'feature', packages: ['ssr'], en: 'New.', it: 'Nuovo.' }] }
    );
    const fixture = createFixture(ReferenceChangelogPage);
    await fixture.whenStable();
    const root = fixture.element.shadowRoot!;

    expect([...root.querySelectorAll('h2')].map(heading => heading.textContent.trim())).toEqual(['1.6.0', '1.5.2']);
    expect([...root.querySelectorAll('.release-date')].map(date => date.textContent.trim())).toEqual(['December 13, 2026', 'November 30, 2026']);
    expect([...root.querySelectorAll('h3')].map(heading => heading.textContent.trim())).toEqual(['Breaking changes', 'Fixes', 'Features']);
    const items = [...root.querySelectorAll('li')];
    expect(items.map(item => item.querySelector('strong')!.textContent)).toEqual(['@xaendar/core, Claude Code plugin', 'VS Code extension', '@xaendar/ssr']);
    expect(items[0].querySelector('code')!.textContent).toBe('clonable');
    expect(root.textContent).not.toContain('No release is listed yet.');
  });
});
