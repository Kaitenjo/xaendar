import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet `user-card.server.spec.ts` rendering a component with the server DOM, shown by the API reference of
 * ssr/testing and by the Testing guide.
 */
export const SERVER_SPEC: SourceFile = {
  name: 'user-card.server.spec.ts',
  lang: 'ts',
  code: `// @vitest-environment node
import { renderFixture } from '@xaendar/ssr/testing';
import { expect, it } from 'vitest';
import { UserCardComponent } from './user-card.xd.component';

it('renders the card of a user on the server', async () => {
  const { markup, page, warnings } = await renderFixture(UserCardComponent, { name: 'Ada' }, { state: { theme: 'dark' } });

  expect(markup()).toContain('<h2>Ada</h2>');
  expect(page.status).toBe(200);
  expect(warnings).toEqual([]);
});`
};

/**
 * The snippet `user-card.hydration.spec.ts` hydrating a component the server rendered, shown by the API reference of
 * ssr/testing and by the Testing guide.
 */
export const HYDRATION_SPEC: SourceFile = {
  name: 'user-card.hydration.spec.ts',
  lang: 'ts',
  code: `import { destroyFixtures } from '@xaendar/core/testing';
import { hydrateFixture } from '@xaendar/ssr/testing';
import { afterEach, expect, it } from 'vitest';
import { UserCardComponent } from './user-card.xd.component';

afterEach(() => destroyFixtures());

it('hydrates the card as the server rendered it', async () => {
  // rejects, listing every difference, when the browser renders another node, text or attribute
  const fixture = await hydrateFixture(UserCardComponent, { name: 'Ada' }, { state: { theme: 'dark' } });

  fixture.query('button')!.click();
  await fixture.whenStable();
  expect(fixture.query('output')!.textContent).toBe('1 follower');
});`
};

/**
 * The snippet `clock.hydration.spec.ts` reading the differences of a hydration, shown by the API reference of
 * ssr/testing.
 */
export const REPORT_SPEC: SourceFile = {
  name: 'clock.hydration.spec.ts',
  lang: 'ts',
  code: `import { destroyFixtures } from '@xaendar/core/testing';
import { hydrateFixture } from '@xaendar/ssr/testing';
import { afterEach, expect, it } from 'vitest';
import { ClockComponent } from './clock.xd.component';

afterEach(() => destroyFixtures());

it('writes the time of the browser again, and nothing else', async () => {
  const { report } = await hydrateFixture(ClockComponent, undefined, { mismatches: 'report' });

  expect(report.errors).toEqual([]);
  expect(report.mismatches.map(mismatch => mismatch.kind)).toEqual(['text']);
});`
};

/**
 * The snippet `banner.hydration.spec.ts` hydrating the HTML a server spec wrote, shown by the API reference of
 * ssr/testing.
 */
export const SERVER_HTML_SPEC: SourceFile = {
  name: 'banner.hydration.spec.ts',
  lang: 'ts',
  code: `import { destroyFixtures } from '@xaendar/core/testing';
import { hydrateHtml } from '@xaendar/ssr/testing';
import { afterEach, expect, it } from 'vitest';
// written by banner.server.spec.ts: await expect(html).toMatchFileSnapshot('./banner.ssr.html')
import serverHtml from './banner.ssr.html?raw';
import type { BannerComponent } from './banner.xd.component';
import './banner.xd.component';

afterEach(() => destroyFixtures());

it('hydrates the HTML of the server, rendered in Node', async () => {
  const fixture = await hydrateHtml<BannerComponent>(serverHtml);

  expect(fixture.element.localName).toBe('app-banner');
});`
};

/**
 * The snippet `page.hydration.spec.ts` watching a hydration by hand, shown by the API reference of ssr/testing.
 */
export const OBSERVED_SPEC: SourceFile = {
  name: 'page.hydration.spec.ts',
  lang: 'ts',
  code: `import { whenStable } from '@xaendar/core/testing';
import { loadServerHtml, observeHydration } from '@xaendar/ssr/testing';
import { expect, it } from 'vitest';
import serverHtml from './page.ssr.html?raw';

it('adopts every node of the server', async () => {
  // inert: no custom element is constructed yet
  const root = loadServerHtml(serverHtml);
  const stop = observeHydration(root);

  await import('./page.xd.component');
  await whenStable();

  expect(stop()).toEqual({ mismatches: [], errors: [] });
});`
};
