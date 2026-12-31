import type { RenderedPage } from '@xaendar/common';
import { loadSignals } from '@xaendar/signals';
import { loadServerDom } from '@xaendar/ssr/dom';

loadSignals();
loadServerDom();

const { inject, provideInitializer, provideRoot } = await import('@xaendar/di');
const { HttpClient, provideHttp, withInterceptors, withServerOrigin } = await import('@xaendar/http');
const { defineRouterOutlet, provideRouter, withGuardTrace } = await import('@xaendar/router');
const { renderPage, renderToStream } = await import('@xaendar/ssr');
const { features } = await import('./features');
const { routes } = await import('./app.routes');
const { interceptors, Visit } = await import('./server.services');
const { TargetRootComponent } = await import('./target-root/target-root.xd.component');

// The API the attacks run beside the server
await provideRoot([
  Visit,
  // On a server of their own, the attacks have who the visitor is learnt before the router knows what the page declares, and the guards traced
  ...process.env['TRACE'] ? [provideInitializer(async () => {
    const visit = inject(Visit);
    visit.answer = await inject(HttpClient).json('api/me');
  })] : [],
  ...provideRouter(routes, ...features, ...process.env['TRACE'] ? [withGuardTrace(() => undefined)] : []),
  ...provideHttp(withServerOrigin(process.env['API_ORIGIN'] ?? 'http://localhost:1'), withInterceptors(interceptors))
]);
defineRouterOutlet();

const RENDER_TIMEOUT = 10_000;

export function render(url: string, request?: Request): Promise<RenderedPage> {
  return (request ? renderToStream : renderPage)(TargetRootComponent, undefined, {
    url,
    request,
    // Given by the proxy that writes the Content-Security-Policy of the page
    nonce: request?.headers.get('x-nonce') ?? undefined,
    // The language of the page, as a site with several chooses it
    locale: request?.headers.get('x-tongue') ?? undefined,
    signal: AbortSignal.timeout(RENDER_TIMEOUT)
  });
}

export { routes };
