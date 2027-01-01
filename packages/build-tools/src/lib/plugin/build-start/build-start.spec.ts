import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';

vi.mock('@xaendar/compiler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xaendar/compiler')>();
  return {
    ...actual,
    cacheDeclarationFiles: vi.fn()
  };
});

vi.mock('@xaendar/language-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xaendar/language-core')>();
  return {
    ...actual,
    cacheRealFiles: vi.fn()
  };
});

vi.mock('../../utils/static-components/static-components.utils', () => ({
  describeStaticComponents: vi.fn(() => 'the report'),
  findStaticComponents: vi.fn()
}));

import { cacheDeclarationFiles } from '@xaendar/compiler';
import { cacheRealFiles } from '@xaendar/language-core';
import type { PluginContext } from 'rolldown';
import { CLIENT_STRATEGY, SERVER_STRATEGY } from '../../costants/plugin-strategies';
import { clearMetadataRegistry, getLibrarySelectorOwner } from '../../registry/metadata-registry/metadata-registry';
import type { StaticComponents } from '../../types/static-components.type';
import { describeStaticComponents, findStaticComponents } from '../../utils/static-components/static-components.utils';
import { createBuildStartHook } from './build-start';

const STATIC_COMPONENTS = { statics: [] } as unknown as StaticComponents;

/**
 * Builds a plugin state for a test to assert on.
 */
function createState(overrides: Partial<XaendarPluginState>): XaendarPluginState {
  return {
    isBuild: true,
    ssr: { entry: 'src/entry-server', staticComponents: true },
    staticReport: true,
    logInfo: vi.fn(),
    strategies: { client: CLIENT_STRATEGY, server: SERVER_STRATEGY },
    ...overrides
  } as XaendarPluginState;
}

/**
 * Runs the hook in an environment.
 */
async function run(state: XaendarPluginState, consumer: 'client' | 'server' = 'client', warn = vi.fn()): Promise<void> {
  const context = { environment: { config: { consumer } }, warn } as unknown as PluginContext;
  await (createBuildStartHook(state) as unknown as (this: PluginContext) => Promise<void>).call(context);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(findStaticComponents).mockResolvedValue(STATIC_COMPONENTS);
});

describe('createBuildStartHook()', () => {
  it('finds the static components of a build rendering on the server, and reports them from the browser', async () => {
    const state = createState({});

    await run(state);

    expect(state.staticComponents).toBe(STATIC_COMPONENTS);
    expect(describeStaticComponents).toHaveBeenCalledWith(STATIC_COMPONENTS, true);
    expect(state.logInfo).toHaveBeenCalledWith('the report');
  });

  it('stops the build of a project whose tsconfig.json cannot be read, and warns of it in the dev server', async () => {
    const warn = vi.fn();

    await expect(run(createState({ projectError: 'cannot be read' }), 'client', warn)).rejects.toThrow('cannot be read');
    expect(findStaticComponents).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();

    await run(createState({ projectError: 'cannot be read', isBuild: false }), 'client', warn);
    expect(warn).toHaveBeenCalledExactlyOnceWith('cannot be read');
  });

  it('reports nothing from the server, which finds them too', async () => {
    const state = createState({});

    await run(state, 'server');

    expect(state.staticComponents).toBe(STATIC_COMPONENTS);
    expect(state.logInfo).not.toHaveBeenCalled();
  });

  it('does nothing in the dev server', async () => {
    const state = createState({ isBuild: false });

    await run(state);

    expect(findStaticComponents).not.toHaveBeenCalled();
    expect(state.logInfo).not.toHaveBeenCalled();
  });

  it('caches the files the type-check and the metadata read, in the build and in the dev server, whose watcher reports the changes', async () => {
    await run(createState({}));
    await run(createState({ isBuild: false }));

    expect(cacheRealFiles).toHaveBeenCalledTimes(2);
    expect(cacheDeclarationFiles).toHaveBeenCalledTimes(2);
  });

  it('searches nothing without ssr.staticComponents, telling from the browser that a report asked for is empty', async () => {
    const off = createState({ ssr: { entry: 'src/entry-server' } });
    const browserOnly = createState({ ssr: undefined });
    const unasked = createState({ ssr: undefined, staticReport: false });

    await run(off);
    await run(off, 'server');
    await run(browserOnly);
    await run(unasked);

    expect(findStaticComponents).not.toHaveBeenCalled();
    expect(off.staticComponents).toBeUndefined();
    expect(off.logInfo).toHaveBeenCalledOnce();
    expect(off.logInfo).toHaveBeenCalledWith('Xaendar: the static components are not searched, so there is nothing to report: set ssr.staticComponents to search them');
    expect(browserOnly.logInfo).toHaveBeenCalledOnce();
    expect(unasked.logInfo).not.toHaveBeenCalled();
  });
});

describe('createBuildStartHook() with compiled libraries', () => {
  it('registers the selectors of the compiled libraries the project depends on, in the dev server too', async () => {
    const library = { manifest: { name: '@acme/ui', selectors: ['ui-card'] } };
    await run(createState({ isBuild: false, packageLibraries: [library as never] }));

    expect(getLibrarySelectorOwner('ui-card')).toBe('@acme/ui');
    clearMetadataRegistry();
  });

  it('warns about a selector two libraries define, which a scope of the application tells apart', async () => {
    const warn = vi.fn();
    const libraries = [{ manifest: { name: '@acme/ui', selectors: ['ui-card'] } }, { manifest: { name: '@other/kit\u0007', selectors: ['ui-card'] } }];

    await run(createState({ isBuild: false, packageLibraries: libraries as never }), 'client', warn);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Selector "ui-card" is defined by both @acme/ui and @other/kit\\u0007'));

    // The build of the server registers them too, without repeating it
    clearMetadataRegistry();
    warn.mockClear();
    await run(createState({ packageLibraries: libraries as never }), 'server', warn);
    expect(getLibrarySelectorOwner('ui-card')).toBe('@acme/ui');
    expect(warn).not.toHaveBeenCalled();
    clearMetadataRegistry();
  });
});
