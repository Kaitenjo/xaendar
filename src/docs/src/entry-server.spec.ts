// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HOME_PAGE, PAGES } from './core/routes/routes';
import { render } from './entry-server';

describe('render()', () => {
  // The first request of a page compiles its modules here, which a busy machine does in more than the time a visitor waits: the test has its own limit
  beforeAll(() => {
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => new AbortController().signal);
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  // The deployment of the site prerenders its pages, and stops at one whose example fails on the server
  it.each([HOME_PAGE, ...PAGES].map(({ path }) => `/en/${path}`))('renders %s', async url => {
    const { status, html } = await render(url);
    expect(status).toBe(200);
    expect(html).toContain('<h1');
  });
});
