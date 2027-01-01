import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `user-card.xd.component.spec.ts`, the spec `xd generate component` writes, shown by the page
 * tools/testing.
 */
export const GENERATED_SPEC: SourceFile = {
  name: 'user-card.xd.component.spec.ts',
  lang: 'ts',
  code: `// user-card/user-card.xd.component.spec.ts, written by xd g c user-card
import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { UserCardComponent } from './user-card.xd.component';

describe('UserCardComponent', () => {
  afterEach(() => destroyFixtures());

  it('renders its template', () => {
    const fixture = createFixture(UserCardComponent);

    expect(fixture.element).toBeInstanceOf(UserCardComponent);
    expect(fixture.query('p')?.textContent).toContain('user-card works!');
  });
});`
};

/**
 * The snippet `user-card.xd.component.spec.ts` faking the server of an `httpRequest()` with an interceptor, shown by
 * the page tools/testing.
 */
export const HTTP_FAKE_SPEC: SourceFile = {
  name: 'user-card.xd.component.spec.ts',
  lang: 'ts',
  code: `import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { provideRoot, resetRoot } from '@xaendar/di';
import type { HttpInterceptor } from '@xaendar/http';
import { HttpError, provideHttp, withInterceptors } from '@xaendar/http';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UserCardComponent } from './user-card.xd.component';

/**
 * Answers the requests in place of the server: no request leaves the spec.
 */
const server = vi.fn<HttpInterceptor>(async request => {
  // The URL is resolved against the address of the document
  const { pathname } = new URL(request.url);
  return pathname === '/api/users/1' ? new Response(JSON.stringify({ id: '1', name: 'Ada' })) : new Response(null, { status: 404 });
});

beforeEach(() => provideRoot([...provideHttp(withInterceptors([server]))]));

afterEach(() => {
  destroyFixtures();
  resetRoot();
  server.mockClear();
});

it('shows the user the server answers', async () => {
  const fixture = createFixture(UserCardComponent, { inputs: { userId: '1' } });

  // Waits for the request, then for what its value renders
  await fixture.whenStable();
  expect(fixture.element.user()?.name).toBe('Ada');
  expect(server).toHaveBeenCalledOnce();
});

it('fails with the status of the response', async () => {
  const fixture = createFixture(UserCardComponent, { inputs: { userId: '2' } });

  await fixture.whenStable();
  expect(fixture.element.user.status()).toBe('error');
  expect(fixture.element.user.error()).toBeInstanceOf(HttpError);
  expect(fixture.element.user.error()).toMatchObject({ status: 404 });
});`
};

/**
 * The snippet `vite.config.ts` running the specs in Chromium (Vitest browser mode), shown by the page tools/testing.
 */
export const BROWSER_VITE_CONFIG: SourceFile = {
  name: 'vite.config.ts',
  lang: 'ts',
  code: `import { playwright } from '@vitest/browser-playwright';
// The defineConfig of Vitest, which types the test options
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'src',
  publicDir: '../public',
  envDir: '..',
  build: {
    emptyOutDir: true,
    outDir: '../dist'
  },
  server: {
    open: true,
    port: 4200,
    forwardConsole: false
  },
  test: {
    // At the root of test, never in test.projects: xd test gives its plugins to this project alone
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: [{ browser: 'chromium' }]
    }
  }
});`
};

/**
 * The snippet `counter.xd.component.spec.ts` clicking the counter with the trusted input of Vitest browser mode, shown
 * by the page tools/testing.
 */
export const BROWSER_SPEC: SourceFile = {
  name: 'counter.xd.component.spec.ts',
  lang: 'ts',
  code: `import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { CounterComponent } from './counter.xd.component';

describe('CounterComponent', () => {
  afterEach(() => destroyFixtures());

  it('counts the click of the user, and tells the new count', async () => {
    const changed = vi.fn();
    const fixture = createFixture(CounterComponent, { inputs: { start: 5 }, events: { changed } });

    // A trusted click, given by Playwright to a button that is visible and enabled
    await userEvent.click(fixture.query('button')!);
    await fixture.whenStable();

    expect(fixture.query('output')!.textContent).toBe('6');
    expect(changed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: 6 }));
  });

  it('is found by its role, through the shadow root, and laid out', async () => {
    const fixture = createFixture(CounterComponent);

    await page.getByRole('button', { name: 'Add one' }).click();

    // Retried until the count shows
    await expect.element(page.getByRole('status')).toHaveTextContent('1');
    expect(fixture.query('button')!.getBoundingClientRect().width).toBeGreaterThan(0);
  });
});`
};

/**
 * The snippet `playwright.config.ts` testing the application end to end against `xd start`, shown by the page
 * tools/testing.
 */
export const PLAYWRIGHT_CONFIG: SourceFile = {
  name: 'playwright.config.ts',
  lang: 'ts',
  code: `import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  // Not *.spec.ts, which xd test runs in a workspace
  testMatch: '**/*.e2e.ts',
  use: { baseURL: 'http://localhost:4200' },
  webServer: {
    // The build: 'npm run build && npm run xd -- preview --port 4200'; with ssr: 'npm run build && npm run serve', on port 3000
    command: 'npm start',
    url: 'http://localhost:4200',
    // An xd start already running is used as it is, out of CI
    reuseExistingServer: !process.env.CI,
    // The server option open of vite.config.ts opens a browser at each start
    env: { BROWSER: 'none' }
  }
});`
};

/**
 * The snippet `counter.e2e.ts`, a Playwright test of a page of the application, shown by the page tools/testing.
 */
export const E2E_SPEC: SourceFile = {
  name: 'counter.e2e.ts',
  lang: 'ts',
  code: `// e2e/counter.e2e.ts
import { expect, test } from '@playwright/test';

test('counts the clicks on the home page', async ({ page }) => {
  const warnings = new Array<string>();
  page.on('console', message => message.type() === 'warning' && warnings.push(message.text()));
  await page.goto('/');

  // The locators of Playwright pierce the open shadow roots
  await page.getByRole('button', { name: 'Add one' }).click();
  await expect(page.getByRole('status')).toHaveText('1');
  // With ssr, a page whose elements or blocks differ from the server's warns as it hydrates
  expect(warnings.filter(warning => warning.startsWith('Xaendar:'))).toEqual([]);
});`
};
