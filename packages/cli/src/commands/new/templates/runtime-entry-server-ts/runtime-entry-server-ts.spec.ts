import { describe, expect, it } from 'vitest';
import { runtimeEntryServerTs } from './runtime-entry-server-ts';

/**
 * Asserts that a source holds some texts in an order.
 *
 * @param content - The source.
 * @param steps - The texts.
 */
function expectInOrder(content: string, steps: readonly string[]): void {
  const found = steps.map(step => content.indexOf(step));
  expect(found).not.toContain(-1);
  expect(found).toEqual(found.toSorted((a, b) => a - b));
}

describe('runtimeEntryServerTs()', () => {
  it('installs the server DOM, loads the catalogs, then imports the application', () => {
    const content = runtimeEntryServerTs('my-app-root', true);

    expectInOrder(content, [
      'loadServerDom();',
      'await import(\'@xaendar/i18n\')',
      'await startI18n(catalogs);',
      'await import(\'./app.routes\')',
      'const { MyAppRootComponent } = await import(\'./my-app-root/my-app-root.xd.component\');',
      // No setLocale: render() is given the language
      'provideRouter(routes, withBases(catalogs.bases!))',
      'defineRouterOutlet();'
    ]);
    expect(content).toContain('export { routes };');
  });

  it('gives each page the language and the base it is asked for', () => {
    for (const routed of [true, false]) {
      const content = runtimeEntryServerTs('my-app-root', routed);

      expect(content).toContain('export function render(url: string, request?: Request, options?: { locale?: string, base?: string }): Promise<RenderedPage> {');
      expect(content).toContain('(request ? renderToStream : renderPage)(MyAppRootComponent, undefined, { ...options, url, request, signal: AbortSignal.timeout(RENDER_TIMEOUT) })');
    }
  });

  it('has no router in a project without one', () => {
    const content = runtimeEntryServerTs('my-app-root', false);

    expectInOrder(content, ['loadServerDom();', 'await startI18n(catalogs);', 'await import(\'./my-app-root/my-app-root.xd.component\');']);
    expect(content).not.toContain('@xaendar/router');
    expect(content).not.toContain('@xaendar/di');
    expect(content).not.toContain('routes');
  });
});
