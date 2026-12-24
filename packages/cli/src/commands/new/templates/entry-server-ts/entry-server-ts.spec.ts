import { describe, expect, it } from 'vitest';
import { entryServerTs } from './entry-server-ts';

describe('entryServerTs()', () => {
  it('installs the Signal polyfill and the server DOM before loading the modules of Xaendar', () => {
    const content = entryServerTs('my-app-root');

    expect(content.indexOf('loadServerDom();')).toBeLessThan(content.indexOf('await import(\'@xaendar/ssr\')'));
    expect(content).toContain('import { loadSignals } from \'@xaendar/signals\';\nimport { loadServerDom } from \'@xaendar/ssr/dom\';\n\nloadSignals();\nloadServerDom();');
  });

  it('renders the root component at the URL of the page, giving its response, streamed for a request', () => {
    const content = entryServerTs('my-app-root');

    expect(content).toContain('import type { RenderedPage } from \'@xaendar/common\';');
    expect(content).toContain('const { renderPage, renderToStream } = await import(\'@xaendar/ssr\');');
    expect(content).toContain('const { MyAppRootComponent } = await import(\'./my-app-root/my-app-root.xd.component\');');
    expect(content).toContain('export function render(url: string, request?: Request): Promise<RenderedPage> {\n  // xd prerender, which makes no request, writes whole pages\n  return (request ? renderToStream : renderPage)(MyAppRootComponent, undefined, { url, request, signal: AbortSignal.timeout(RENDER_TIMEOUT) });\n}');
  });

  it('gives up on a page after a timeout, so that a request never answered holds nothing', () => {
    const content = entryServerTs('my-app-root');

    expect(content).toContain('const RENDER_TIMEOUT = 10_000;');
  });

  it('tells how to prerender the route table of the application', () => {
    const content = entryServerTs('my-app-root');

    expect(content).toContain('With "prerender": true in the ssr of xaendar.json');
    expect(content).toContain('export const prerenderParams = { \'/products/:id\': async () => (await listProducts()).map(({ id }) => ({ id })) };');
  });
});
