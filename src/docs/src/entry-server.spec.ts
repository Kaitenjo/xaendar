// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { HOME_PAGE, PAGES } from './core/routes/routes';
import { render } from './entry-server';

describe('render()', { timeout: 30_000 }, () => {
  // The deployment of the site prerenders its pages, and stops at one whose example fails on the server
  it.each([HOME_PAGE, ...PAGES].map(({ path }) => `/en/${path}`))('renders %s', async url => {
    const { status, html } = await render(url);
    expect(status).toBe(200);
    expect(html).toContain('<h1');
  });
});
