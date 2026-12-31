import { resolve } from 'node:path';
import { build, type Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';

/**
 * What each feature of `provideRouter` adds to the bundle: the class extending the router with it.
 */
const FEATURES = { withGuards: 'GuardedRouter', withPreloads: 'PreloadingRouter', withHead: 'HeadedRouter', withViewTransitions: 'AnimatedRouter', withAnnouncer: 'AnnouncingRouter', withServerPaths: 'LeavingRouter', withChunkReload: 'ReloadingRouter', withFocus: 'FocusingRouter', withPreloadCache: 'CachingRouter', withRouteProviders: 'ProvidingRouter', withBases: 'RebasingRouter' };

/**
 * The argument of the features that need one.
 */
const ARGUMENTS: Partial<Record<string, string>> = { withHead: '() => undefined', withBases: '{ en: "/en/" }' };

/**
 * The features bringing the guards: the values of a route load once they let the navigation go, and the change of base is
 * the last of them.
 */
const GUARDING = ['withPreloads', 'withBases'];

/**
 * What the router keeps only to preload values.
 */
const PRELOAD_CODE = ['PreloadingRouter', '_preload', '_prefetched', 'PREFETCH_LIFE', 'queryChanged', 'preloadOn'];

/**
 * What the router keeps only to run guards and redirects.
 */
const GUARD_CODE = ['matchGuarded', 'Redirection', 'loadDocument', '_injectFor', '_reused'];

/**
 * What the router keeps only to render the page of a request on the server.
 */
const SERVER_CODE = ['ServedRouter', '_startOnServer', '_respond', 'xaendar.serverContent', 'isPlainJson'];

/**
 * What the router keeps only to reuse, for the first URL, what the server preloaded.
 */
const HYDRATION_CODE = ['preloadedByServer', 'readTransfer'];

/**
 * What the outlet keeps only to adopt the element the server rendered.
 */
const ADOPTION_CODE = ['adoptRendered(', 'xaendar.hydrate'];

/**
 * Bundles a module importing the given exports of the router as the plugin of `@xaendar/build-tools` bundles an
 * application, with the flags of the server and of the hydration defined as given, without comments, which may name
 * what the code left out.
 */
async function bundle(code: string, server = false, hydration = false): Promise<string> {
  const entry = resolve(import.meta.dirname, 'public-api.ts').replaceAll('\\', '/');
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    define: { __XAENDAR_SERVER__: String(server), __XAENDAR_HYDRATION__: String(hydration), __XAENDAR_DEV__: 'false' },
    resolve: { tsconfigPaths: true },
    plugins: [{
      name: 'entry',
      resolveId: id => id === 'entry' ? '\0entry' : null,
      load: id => id === '\0entry' ? code.replaceAll('@xaendar/router', entry) : null
    }],
    build: { write: false, minify: false, rolldownOptions: { input: 'entry', output: { comments: false } } }
  }) as Rolldown.RolldownOutput;
  return output.output.map(chunk => chunk.type === 'chunk' ? chunk.code : '').join('');
}

/**
 * The module of an application starting the router with the given features.
 */
function application(...features: string[]): string {
  const names = features.map(feature => feature.slice(0, feature.indexOf('(')));
  return `import { defineRouterOutlet, provideRouter${names.map(name => `, ${name}`).join('')} } from '@xaendar/router';
console.log(provideRouter([], ${features.join(', ')}), defineRouterOutlet);`;
}

/**
 * Tells which of the given names a bundle holds.
 */
function found(code: string, names: readonly string[]): string[] {
  return names.filter(name => code.includes(name));
}

describe('the bundle of @xaendar/router', () => {
  it('holds nothing of the router for an application importing a helper only', async () => {
    const code = await bundle(`import { notFound } from '@xaendar/router'; console.log(notFound);`);
    expect(found(code, ['Router = class', 'DIToken', 'Signal.', 'RouteRecord'])).toEqual([]);
    expect(code).toContain('NotFoundError');
  });

  it('holds the features an application gives only', async () => {
    const every = Object.values(FEATURES);
    const plain = await bundle(application());
    expect(found(plain, [...every, '_sequence', '_settle', ...GUARD_CODE, ...PRELOAD_CODE, '_serve(', 'startViewTransition', 'aria-live', 'provideOn', 'createInjector'])).toEqual([]);
    expect(plain).toContain('Router = class');
    expect(found(plain, ['BATCHES', 'queueMicrotask(() => {\n      BATCHES'])).toEqual([]);
    expect(await bundle(`import { queryParam } from '@xaendar/router'; console.log(queryParam);`)).toContain('BATCHES');
    expect(found(plain, ['navigation.back()'])).toEqual([]);
    expect(await bundle(`import { back } from '@xaendar/router'; console.log(back);`)).toContain('navigation.back()');
    expect(found(plain, ['withBases', 'switchBase', 'enterBase', 'normalizeBases'])).toEqual([]);
    expect(await bundle(`import { switchBase } from '@xaendar/router'; console.log(switchBase);`)).not.toContain('RebasingRouter');
    for (const [feature, name] of Object.entries(FEATURES)) {
      expect(found(await bundle(application(`${feature}(${ARGUMENTS[feature] ?? ''})`)), every)).toEqual(GUARDING.includes(feature) ? ['GuardedRouter', name] : [name]);
    }

    expect(found(await bundle(application('withGuards()', 'withPreloads()', 'withHead(() => undefined)', 'withViewTransitions()', 'withAnnouncer()', 'withFocus()', 'withPreloadCache()', 'withRouteProviders()', 'withBases({ en: "/en/" })', 'withServerPaths(\'logout\')', 'withChunkReload()', 'withTitle(title => title)', 'withErrorComponent(HTMLElement)')), every)).toEqual(every);
  });

  it('leaves the preloads out of an application whose routes only have guards and redirects', async () => {
    expect(found(await bundle(application('withGuards()')), PRELOAD_CODE)).toEqual([]);
    expect(found(await bundle(application('withPreloads()')), PRELOAD_CODE)).toEqual(PRELOAD_CODE);
  });

  it('leaves the rendering of a request out of the bundle of the browser', async () => {
    const preloading = application('withPreloads()');
    expect(found(await bundle(preloading, false, true), SERVER_CODE)).toEqual([]);
    expect(found(await bundle(preloading, true, true), SERVER_CODE)).toEqual(SERVER_CODE);
    // without preloads, nothing is transferred to the browser
    expect(found(await bundle(application('withGuards()'), true, true), SERVER_CODE)).toEqual(SERVER_CODE.filter(name => name !== 'isPlainJson'));
  });

  it('leaves the warnings of the development out of a build for production', async () => {
    expect(found(await bundle(application('withGuards()')), ['no route matches', 'warnUnmatched'])).toEqual([]);
  });

  it('leaves the reading of what the server preloaded out of an application not rendered on the server', async () => {
    const preloading = application('withPreloads()');
    expect(found(await bundle(preloading, false, false), HYDRATION_CODE)).toEqual([]);
    expect(found(await bundle(preloading, false, true), HYDRATION_CODE)).toEqual(HYDRATION_CODE);
    expect(found(await bundle(application('withGuards()'), false, true), HYDRATION_CODE)).toEqual([]);
  });

  it('leaves the adoption of the page of the server out of an application not rendered on the server', async () => {
    expect(found(await bundle(application()), ADOPTION_CODE)).toEqual([]);
    expect(found(await bundle(application(), false, true), ADOPTION_CODE)).toEqual(ADOPTION_CODE);
  });
});
