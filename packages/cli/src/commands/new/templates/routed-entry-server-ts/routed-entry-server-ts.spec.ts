import { describe, expect, it } from 'vitest';
import { routedEntryServerTs } from './routed-entry-server-ts';

describe('routedEntryServerTs()', () => {
  it('installs the server DOM before loading the router and the components', () => {
    const content = routedEntryServerTs('my-app-root');

    expect(content.indexOf('loadServerDom();')).toBeLessThan(content.indexOf('await import(\'@xaendar/di\')'));
    expect(content).toContain('const { MyAppRootComponent } = await import(\'./my-app-root/my-app-root.xd.component\');');
  });

  it('starts the router of each page on the routes of the application and defines the outlet', () => {
    expect(routedEntryServerTs('my-app-root')).toContain('await provideRoot(provideRouter(routes));\ndefineRouterOutlet();');
  });

  it('renders the root component at the URL of the page, with its request and a timeout', () => {
    expect(routedEntryServerTs('my-app-root'))
      .toContain('return (request ? renderToStream : renderPage)(MyAppRootComponent, undefined, { url, request, signal: AbortSignal.timeout(RENDER_TIMEOUT) });');
  });

  it('exports the routes xd prerender reads', () => {
    expect(routedEntryServerTs('my-app-root')).toContain('export { routes };');
  });
});
