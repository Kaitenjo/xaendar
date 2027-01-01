import { WriteStream } from 'node:tty';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@xaendar/language-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@xaendar/language-core')>();
  return {
    ...actual,
    loadTsConfig: vi.fn()
  };
});

vi.mock('../build-end/build-end', () => ({
  createBuildEndHook: vi.fn()
}));

vi.mock('../config-resolved/config-resolved', () => ({
  createConfigResolvedHook: vi.fn()
}));

vi.mock('../configure-server/configure-server', () => ({
  createConfigureServerHook: vi.fn()
}));

vi.mock('../hot-update/hot-update', () => ({
  createHotUpdateHook: vi.fn()
}));

vi.mock('../load/load', () => ({
  createLoadHook: vi.fn()
}));

vi.mock('../resolve-id/resolve-id', () => ({
  createResolveIdHook: vi.fn()
}));

vi.mock('../transform/transform', () => ({
  createTransformHook: vi.fn()
}));

vi.mock('../watch-change/watch-change', () => ({
  createWatchChangeHook: vi.fn()
}));

import { loadTsConfig } from '@xaendar/language-core';
import { resolve } from 'node:path';
import { CLIENT_STRATEGY, SERVER_STRATEGY } from '../../costants/plugin-strategies';
import { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import { createBuildEndHook } from '../build-end/build-end';
import { createConfigResolvedHook } from '../config-resolved/config-resolved';
import { createConfigureServerHook } from '../configure-server/configure-server';
import { createHotUpdateHook } from '../hot-update/hot-update';
import { createLoadHook } from '../load/load';
import { createResolveIdHook } from '../resolve-id/resolve-id';
import { createTransformHook } from '../transform/transform';
import { createWatchChangeHook } from '../watch-change/watch-change';
import { xaendarPlugin } from './plugin';

/**
 * Mocked `resolveId` hook handler returned by `createResolveIdHook`.
 */
let resolveIdHook: NonNullable<ReturnType<typeof createResolveIdHook>>;

/**
 * Mocked `load` hook handler returned by `createLoadHook`.
 */
let loadHook: NonNullable<ReturnType<typeof createLoadHook>>;

/**
 * Mocked `transform` hook handler returned by `createTransformHook`.
 */
let transformHook: NonNullable<ReturnType<typeof createTransformHook>>;

/**
 * Mocked `watchChange` hook handler returned by `createWatchChangeHook`.
 */
let watchChangeHook: NonNullable<ReturnType<typeof createWatchChangeHook>>;

/**
 * Mocked `hotUpdate` hook handler returned by `createHotUpdateHook`.
 */
let hotUpdateHook: NonNullable<ReturnType<typeof createHotUpdateHook>>;

/**
 * Mocked `configureServer` hook handler returned by `createConfigureServerHook`.
 */
let configureServerHook: NonNullable<ReturnType<typeof createConfigureServerHook>>;

/**
 * Mocked `buildEnd` hook handler returned by `createBuildEndHook`.
 */
let buildEndHook: NonNullable<ReturnType<typeof createBuildEndHook>>;

/**
 * Mocked `configResolved` hook handler returned by `createConfigResolvedHook`.
 */
let configResolvedHook: NonNullable<ReturnType<typeof createConfigResolvedHook>>;

beforeEach(() => {
  vi.clearAllMocks();
  resolveIdHook = {} as NonNullable<ReturnType<typeof createResolveIdHook>>;
  loadHook = {} as NonNullable<ReturnType<typeof createLoadHook>>;
  transformHook = {} as NonNullable<ReturnType<typeof createTransformHook>>;
  watchChangeHook = {} as NonNullable<ReturnType<typeof createWatchChangeHook>>;
  hotUpdateHook = {} as NonNullable<ReturnType<typeof createHotUpdateHook>>;
  configureServerHook = {} as NonNullable<ReturnType<typeof createConfigureServerHook>>;
  configResolvedHook = {} as NonNullable<ReturnType<typeof createConfigResolvedHook>>;
  vi.mocked(createConfigResolvedHook).mockReturnValue(configResolvedHook);
  buildEndHook = {} as NonNullable<ReturnType<typeof createBuildEndHook>>;
  vi.mocked(createBuildEndHook).mockReturnValue(buildEndHook);
  vi.mocked(loadTsConfig).mockReturnValue({ options: { target: 99 }, fileNames: ['/project/src/globals.d.ts'], configPath: '/project/tsconfig.json' });
  vi.mocked(createConfigureServerHook).mockReturnValue(configureServerHook);
  vi.mocked(createResolveIdHook).mockReturnValue(resolveIdHook);
  vi.mocked(createLoadHook).mockReturnValue(loadHook);
  vi.mocked(createTransformHook).mockReturnValue(transformHook);
  vi.mocked(createWatchChangeHook).mockReturnValue(watchChangeHook);
  vi.mocked(createHotUpdateHook).mockReturnValue(hotUpdateHook);
});

describe('xaendarPlugin()', () => {
  it('runs the compiler extensions in a hook before the ones of any plugin, on the modules of the project only', () => {
    const [source] = xaendarPlugin();

    expect(source).toEqual({ name: 'xaendar:source', resolveId: { order: 'pre', filter: { id: expect.any(RegExp) }, handler: expect.any(Function) }, transform: { order: 'pre', filter: { id: { include: expect.any(RegExp), exclude: expect.any(RegExp) } }, handler: expect.any(Function) } });
  });

  it('builds a Vite plugin wiring the config, configEnvironment, configResolved, resolveId, load, transform, buildEnd, watchChange, hotUpdate, configureServer and configureVitest hooks', () => {
    const [, plugin] = xaendarPlugin();

    expect(plugin.name).toBe('xaendar');
    expect(plugin.config).toEqual(expect.any(Function));
    expect(plugin.configEnvironment).toEqual(expect.any(Function));
    expect(plugin.configResolved).toBe(configResolvedHook);
    expect(plugin.resolveId).toBe(resolveIdHook);
    expect(plugin.load).toBe(loadHook);
    expect(plugin.transform).toBe(transformHook);
    expect(plugin.buildEnd).toBe(buildEndHook);
    expect(plugin.buildStart).toEqual(expect.any(Function));
    expect(plugin.watchChange).toBe(watchChangeHook);
    expect(plugin.hotUpdate).toBe(hotUpdateHook);
    expect(plugin.configureServer).toBe(configureServerHook);
    expect(plugin).toHaveProperty('configureVitest', expect.any(Function));
  });

  it('gives the plugins of the sources, of the components and of the files waiting for each other', () => {
    expect(xaendarPlugin().map(({ name }) => name)).toEqual(['xaendar:source', 'xaendar', 'xaendar:unneeded-imports']);
  });

  it('shares a single plugin state with a real NodeCompilerHost and the loaded tsconfig across every hook', () => {
    xaendarPlugin();

    const stateArg = vi.mocked(createTransformHook).mock.calls[0][0];

    expect(stateArg.host).toBeInstanceOf(NodeCompilerHost);
    expect(stateArg.compilerOptions).toEqual({ target: 99 });
    expect(loadTsConfig).toHaveBeenCalledWith(process.cwd());
    expect(stateArg.projectFileNames).toEqual(['/project/src/globals.d.ts']);
    expect(vi.mocked(createLoadHook).mock.calls[0][0]).toBe(stateArg);
    expect(vi.mocked(createWatchChangeHook).mock.calls[0][0]).toBe(stateArg);
    expect(vi.mocked(createConfigureServerHook).mock.calls[0][0]).toBe(stateArg);
    expect(vi.mocked(createConfigResolvedHook).mock.calls[0][0]).toBe(stateArg);
    expect(vi.mocked(createBuildEndHook).mock.calls[0][0]).toBe(stateArg);
    expect(vi.mocked(createHotUpdateHook).mock.calls[0][0]).toBe(stateArg);
  });

  it('reads the configuration of TypeScript again once the watchChange hook forgets it, when a hook asks for it', () => {
    xaendarPlugin();
    const state = vi.mocked(createTransformHook).mock.calls[0][0];
    const forgetTsConfig = vi.mocked(createWatchChangeHook).mock.calls[0][1];
    expect(state.compilerOptions).toBe(state.compilerOptions);
    vi.mocked(loadTsConfig).mockClear().mockReturnValue({ options: { strict: true }, fileNames: ['/project/src/build-info.d.ts'], configPath: '/project/tsconfig.json', error: 'cannot be read' });

    forgetTsConfig();
    forgetTsConfig();

    expect(loadTsConfig).not.toHaveBeenCalled();
    expect(state.compilerOptions).toEqual({ strict: true });
    expect(state.projectFileNames).toEqual(['/project/src/build-info.d.ts']);
    expect(state.projectError).toBe('cannot be read');
    expect(loadTsConfig).toHaveBeenCalledTimes(1);
  });

  it('logs through the logger of the dev server, or the console, and reports the components as asked', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    xaendarPlugin({ staticReport: true });
    const state = vi.mocked(createTransformHook).mock.calls[0][0];
    const logger = { info: vi.fn() };

    state.logInfo('a');
    state.setLogger(logger as never);
    state.logInfo('b');

    expect(state.staticReport).toBe(true);
    expect(info).toHaveBeenCalledExactlyOnceWith('a');
    expect(logger.info).toHaveBeenCalledExactlyOnceWith('b');
    info.mockRestore();
  });

  it('stores the patterns of the custom elements of other libraries in the state, none by default', () => {
    xaendarPlugin({ customElements: ['sl-*'] });
    xaendarPlugin();

    expect(vi.mocked(createTransformHook).mock.calls[0][0].customElements).toEqual(['sl-*']);
    expect(vi.mocked(createTransformHook).mock.calls[1][0].customElements).toEqual([]);
  });

  it('stores whether the templates warn about the events the elements do not declare in the state, true by default', () => {
    xaendarPlugin({ strictEvents: false });
    xaendarPlugin();

    expect(vi.mocked(createTransformHook).mock.calls[0][0].strictEvents).toBe(false);
    expect(vi.mocked(createTransformHook).mock.calls[1][0].strictEvents).toBe(true);
  });

  it('stores the compiler extensions listed in xaendar.json in the state, none by default, the ones of a library built from its own options first', () => {
    xaendarPlugin({ compilerExtensions: ['@acme/ext', './local.js'] });
    xaendarPlugin();
    xaendarPlugin({ compilerExtensions: ['@acme/ignored'], library: { name: 'charts', root: '/ws/libraries/charts', compilerExtensions: ['@acme/ext'] } });

    expect(vi.mocked(createTransformHook).mock.calls[0][0].compilerExtensionNames).toEqual(['@acme/ext', './local.js']);
    expect(vi.mocked(createTransformHook).mock.calls[1][0].compilerExtensionNames).toEqual([]);
    expect(vi.mocked(createTransformHook).mock.calls[2][0].compilerExtensionNames).toEqual(['@acme/ext']);
  });

  it('transforms the index.html, into the one of the locale the config hook describes in the state', () => {
    const [, plugin] = xaendarPlugin({ i18n: { locale: 'it' } });
    const state = vi.mocked(createTransformHook).mock.calls.at(-1)![0];

    expect(state.i18n).toEqual({ locale: 'it' });
    state.localeHtml = { lang: 'it', dir: 'ltr' };
    expect((plugin.transformIndexHtml as unknown as (html: string, context: object) => string)('<html></html>', { path: '/index.html' })).toBe('<html lang="it" dir="ltr"></html>');
  });

  it('makes a build holding every locale one of no locale, whose catalogs the config hook reads', () => {
    const [, plugin] = xaendarPlugin({ i18n: { mode: 'runtime', sourceLocale: 'en', catalogs: { it: { a: 'b' } } } });

    const [state] = vi.mocked(createTransformHook).mock.calls[0];
    expect(state.extensionOptions).toEqual({ '@xaendar/i18n': {} });
    expect(state.i18n).toBeUndefined();
    expect(plugin.generateBundle).toEqual({ order: 'post', handler: expect.any(Function) });
    expect(xaendarPlugin({ i18n: { locale: 'it' } })[1].generateBundle).toBeUndefined();
    expect(xaendarPlugin({ ssr: { entry: 'src/entry-server' } })[1].generateBundle).toEqual({ order: 'post', handler: expect.any(Function) });
  });

  it('stores the i18n option as the options of the compiler extension @xaendar/i18n, none by default', () => {
    const i18n = { locale: 'it', catalog: { a: 'b' } };
    xaendarPlugin({ i18n });
    xaendarPlugin();

    expect(vi.mocked(createTransformHook).mock.calls[0][0].extensionOptions).toEqual({ '@xaendar/i18n': i18n });
    expect(vi.mocked(createTransformHook).mock.calls[1][0].extensionOptions).toBeUndefined();
  });

  it('stores the rendering on the server in the state, none by default', () => {
    xaendarPlugin({ ssr: { entry: 'src/entry-server.ts' } });
    xaendarPlugin();

    expect(vi.mocked(createTransformHook).mock.calls[0][0].ssr).toEqual({ entry: 'src/entry-server.ts' });
    expect(vi.mocked(createTransformHook).mock.calls[1][0].ssr).toBeUndefined();
  });

  it('gives the server the strategy of the server rendering only with ssr, the browser always its own', () => {
    xaendarPlugin({ ssr: { entry: 'src/entry-server.ts' } });
    xaendarPlugin();

    const [rendering, browserOnly] = vi.mocked(createTransformHook).mock.calls.map(call => call[0].strategies);
    expect(rendering.client).toBe(CLIENT_STRATEGY);
    expect(rendering.server).toBe(SERVER_STRATEGY);
    expect(browserOnly.client).toBe(CLIENT_STRATEGY);
    expect(browserOnly.server).toBe(CLIENT_STRATEGY);
  });

  it('builds a library with the tsconfig.json of its folder and its options, for the server too when it renders there', () => {
    xaendarPlugin({ library: { name: '@acme/ui', root: '/ws/libraries/ui', ssr: true } });
    xaendarPlugin({ library: { name: 'charts', root: '/ws/libraries/charts', dependencies: { '@acme/ui': '/ws/dist/ui' } } });
    xaendarPlugin();

    const [rendering, browserOnly, project] = vi.mocked(createTransformHook).mock.calls.map(call => call[0]);
    expect(rendering.compilerOptions).toEqual({ target: 99 });
    expect(loadTsConfig).toHaveBeenCalledExactlyOnceWith(resolve('/ws/libraries/ui'));
    expect(rendering.libraries).toEqual([expect.objectContaining({ name: '@acme/ui', ssr: true })]);
    expect(rendering.library).toEqual(Object.assign({ dependencies: undefined }, rendering.libraries![0]));
    expect(browserOnly.library).toEqual(expect.objectContaining({ name: 'charts', dependencies: { '@acme/ui': '/ws/dist/ui' } }));
    expect(project.library).toBeUndefined();
    expect(rendering.ssr).toBeUndefined();
    expect(rendering.strategies.server).toBe(SERVER_STRATEGY);
    expect(browserOnly.strategies.server).toBe(CLIENT_STRATEGY);
  });

  it('logs to the console when no logger has been set yet', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    xaendarPlugin();
    const state = vi.mocked(createTransformHook).mock.calls[0][0];
    state.logError(new Error('boom'), 'Something failed');

    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy.mock.calls[0][0]).toContain('Xaendar: Something failed');

    consoleErrorSpy.mockRestore();
  });

  it('logs to the active logger once one has been set via setLogger', () => {
    xaendarPlugin();
    const state = vi.mocked(createTransformHook).mock.calls[0][0];
    const logger = { error: vi.fn() };

    state.setLogger(logger as unknown as Parameters<typeof state.setLogger>[0]);
    state.logError(new Error('boom'), 'Something failed');

    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error.mock.calls[0][0]).toContain('Xaendar: Something failed');
  });

  it.each([
    ['in a terminal', true, { FORCE_COLOR: '1' }, '\x1b[31m\rXaendar: Something failed\nboom \x1b[39m\n'],
    ['in a file or in the log of a CI', false, { NO_COLOR: undefined, FORCE_COLOR: undefined }, 'Xaendar: Something failed\nboom \n'],
    ['when NO_COLOR asks for none', true, { NO_COLOR: '1', FORCE_COLOR: undefined }, '\rXaendar: Something failed\nboom \n']
  ])('writes the errors in red only where the colors are read: %s', (_name, isTTY, variables, expected) => {
    for (const [name, value] of Object.entries(variables)) {
      vi.stubEnv(name, value);
    }

    // The process of the specs writes to no terminal: the one of the test tells its colors as a terminal does
    const stderr = Object.create(process.stderr, { isTTY: { value: isTTY }, getColorDepth: { value: WriteStream.prototype.getColorDepth } }) as typeof process.stderr;
    const get = vi.spyOn(process, 'stderr', 'get').mockReturnValue(stderr);
    const logger = { error: vi.fn() };
    try {
      xaendarPlugin();
      const state = vi.mocked(createTransformHook).mock.calls[0][0];
      state.setLogger(logger as unknown as Parameters<typeof state.setLogger>[0]);
      state.logError('boom', 'Something failed');
    } finally {
      vi.unstubAllEnvs();
      get.mockRestore();
    }

    expect(logger.error).toHaveBeenCalledExactlyOnceWith(expected);
  });

  it('falls back to an empty stack trace when the error is not an Error instance', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    xaendarPlugin();
    const state = vi.mocked(createTransformHook).mock.calls[0][0];
    state.logError('a plain string error \u001b[2J', 'Something failed');

    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy.mock.calls[0][0]).toContain('Xaendar: Something failed\na plain string error \\u001b[2J');

    consoleErrorSpy.mockRestore();
  });

  it('resets the logger back to unset, falling back to console again', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    xaendarPlugin();
    const state = vi.mocked(createTransformHook).mock.calls[0][0];
    const logger = { error: vi.fn() };

    state.setLogger(logger as unknown as Parameters<typeof state.setLogger>[0]);
    state.setLogger(undefined);
    state.logError(new Error('boom'), 'Something failed');

    expect(logger.error).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);

    consoleErrorSpy.mockRestore();
  });
});
