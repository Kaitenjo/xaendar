import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const KEY = Symbol.for('xaendar.locale');

/**
 * What the code of a page reads the locale with.
 */
const read = () => (globalThis as { [KEY]?: () => string | undefined })[KEY]?.();

beforeAll(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, KEY);
});

/**
 * Loads the module anew, as a server starting, with a registry and what creates the runtime of a page.
 */
async function load() {
  vi.resetModules();
  const { ServerCustomElementRegistry } = await import('../../dom/server-custom-element-registry/server-custom-element-registry');
  const { runInPage } = await import('./page-context.util');
  const { _createServerRuntime, _runOnServer } = await import('../server-runtime/server-runtime.util');
  const createPage = (locale?: string) => {
    const runtime = _createServerRuntime(undefined);
    runtime.context.locale = locale;
    return runtime;
  };
  return { runInPage, createPage, runOnServer: _runOnServer, registry: new ServerCustomElementRegistry() };
}

/**
 * Waits for a turn of the event loop.
 */
const turn = () => new Promise(resolve => setTimeout(resolve));

const RUNTIMES_WITHOUT_STORAGE: [string, unknown][] = [['no process', undefined], ['a process without getBuiltinModule', {}], ['a process without the module', { getBuiltinModule: () => undefined }]];

describe('runInPage', () => {
  it('gives each page its locale across its awaits, and none out of them nor in a page given none', async () => {
    const { runInPage, createPage } = await load();
    expect(read()).toBeUndefined();
    const page = async (): Promise<unknown[]> => {
      const seen = [read()];
      for (let i = 0; i < 3; i++) {
        await turn();
        seen.push(read());
      }

      return seen;
    };

    const pages = await Promise.all([runInPage(createPage('it').context, page), runInPage(createPage('en').context, page), runInPage(createPage().context, page)]);

    expect(pages).toEqual([['it', 'it', 'it', 'it'], ['en', 'en', 'en', 'en'], [undefined, undefined, undefined, undefined]]);
    expect(read()).toBeUndefined();
  });

  it('gives the locale from the evaluation of its module, which needs no Signal: loadSignals() may run after its import', async () => {
    const { Signal } = globalThis as { Signal?: unknown };
    vi.stubGlobal('Signal', undefined);
    await load();
    expect(KEY in globalThis).toBe(true);

    vi.stubGlobal('Signal', Signal);
    expect(read()).toBeUndefined();
  });

  it.each(RUNTIMES_WITHOUT_STORAGE)('reads the locale of the runtime of the page rendering on %s', async (_case, process) => {
    const { runInPage, createPage, runOnServer } = await load();
    vi.stubGlobal('process', process);
    const page = createPage('it');

    expect(runInPage(page.context, () => runOnServer(page, read))).toBe('it');
    expect(read()).toBeUndefined();
  });

  it('knows the page waiting for an element, also after an await once some code waited out of a known page', async () => {
    const { runInPage, createPage, runOnServer, registry } = await load();
    const getBuiltinModule = vi.spyOn(process, 'getBuiltinModule');
    const later = async () => {
      await turn();
      registry.whenDefined('x-later');
    };
    const pages = Array.from({ length: 3 }, () => createPage());

    runInPage(pages[0].context, () => runOnServer(pages[0], () => registry.whenDefined('x-vendor')));
    expect(pages[0].context.definitionWaits).toHaveLength(1);
    // Nothing to keep the page for yet
    expect(getBuiltinModule).not.toHaveBeenCalled();
    await runInPage(pages[1].context, later);
    expect(getBuiltinModule).toHaveBeenCalledOnce();
    expect(pages[1].context.definitionWaits).toHaveLength(0);
    await runInPage(pages[2].context, later);
    expect(pages[2].context.definitionWaits).toHaveLength(1);
  });

  it.each(RUNTIMES_WITHOUT_STORAGE)('waits for an element out of a known page on %s', async (_case, process) => {
    const { runInPage, createPage, registry } = await load();
    vi.stubGlobal('process', process);
    const page = createPage();
    const Card = class { } as unknown as CustomElementConstructor;

    const waiting = runInPage(page.context, () => registry.whenDefined('x-card'));
    runInPage(page.context, () => registry.whenDefined('x-other'));
    registry.define('x-card', Card);

    await expect(waiting).resolves.toBe(Card);
    expect(page.context.definitionWaits).toHaveLength(0);
  });
});
