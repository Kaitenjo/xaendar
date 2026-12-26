import type { RenderedPage } from '@xaendar/common';
import { loadSignals } from '@xaendar/signals';
import { loadServerDom } from '@xaendar/ssr/dom';

loadSignals();
loadServerDom();

const { provideRoot } = await import('@xaendar/di');
const { provideHttp, withServerOrigin } = await import('@xaendar/http');
const { defineRouterOutlet, provideRouter } = await import('@xaendar/router');
const { renderPage, renderToStream } = await import('@xaendar/ssr');
const { features } = await import('./features');
const { routes } = await import('./app.routes');
const { TargetRootComponent } = await import('./target-root/target-root.xd.component');

// The API the attacks run beside the server
await provideRoot([...provideRouter(routes, ...features), ...provideHttp(withServerOrigin(process.env['API_ORIGIN'] ?? 'http://localhost:1'))]);
defineRouterOutlet();

const RENDER_TIMEOUT = 10_000;

export function render(url: string, request?: Request): Promise<RenderedPage> {
  return (request ? renderToStream : renderPage)(TargetRootComponent, undefined, {
    url,
    request,
    // Given by the proxy that writes the Content-Security-Policy of the page
    nonce: request?.headers.get('x-nonce') ?? undefined,
    signal: AbortSignal.timeout(RENDER_TIMEOUT)
  });
}

export { routes };
