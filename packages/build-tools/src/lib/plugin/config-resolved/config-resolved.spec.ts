import type { MinimalPluginContextWithoutEnvironment, ResolvedConfig } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { createConfigResolvedHook } from './config-resolved';

function resolveState(command: 'build' | 'serve', cssMinify: ResolvedConfig['build']['cssMinify']): XaendarPluginState {
  const state = { minifyStyles: false, isBuild: false } as XaendarPluginState;
  createConfigResolvedHook(state).call({} as MinimalPluginContextWithoutEnvironment, { command, root: '/project', build: { cssMinify } } as ResolvedConfig);
  return state;
}

function resolve(command: 'build' | 'serve', cssMinify: ResolvedConfig['build']['cssMinify']): boolean {
  return resolveState(command, cssMinify).minifyStyles;
}

describe('createConfigResolvedHook()', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('enables style minification in a build with CSS minification on', () => {
    expect(resolve('build', 'lightningcss')).toBe(true);
    expect(resolve('build', true)).toBe(true);
  });

  it('keeps it disabled when CSS minification is turned off', () => {
    expect(resolve('build', false)).toBe(false);
  });

  it('keeps it disabled in dev', () => {
    expect(resolve('serve', 'lightningcss')).toBe(false);
  });

  it('records whether the plugin runs in a build', () => {
    expect(resolveState('build', false).isBuild).toBe(true);
    expect(resolveState('build', false).root).toBe('/project');
    expect(resolveState('serve', 'lightningcss').isBuild).toBe(false);
  });

  it('records whether the pages preload their modules: in the build of an application, unless Vite is told not to', () => {
    const run = (command: 'build' | 'serve', modulePreload: ResolvedConfig['build']['modulePreload'], library?: object): boolean | undefined => {
      const state = { library } as unknown as XaendarPluginState;
      createConfigResolvedHook(state).call({} as MinimalPluginContextWithoutEnvironment, { command, root: '/project', build: { modulePreload } } as ResolvedConfig);
      return state.modulePreload;
    };

    expect(run('build', { polyfill: true })).toBe(true);
    expect(run('build', false)).toBe(false);
    expect(run('build', { polyfill: true }, {})).toBe(false);
    expect(run('serve', { polyfill: true })).toBe(false);
  });

  it('has the resolvers of Vite look for the files again after a change', () => {
    const createResolver = vi.fn();
    const config = { command: 'serve', build: {}, createResolver } as unknown as ResolvedConfig;

    createConfigResolvedHook({} as XaendarPluginState).call({} as MinimalPluginContextWithoutEnvironment, config);

    expect(config.createResolver).not.toBe(createResolver);
  });

  it('warns of the extensions of the dependencies the project does not list, once for all the builds of a command', () => {
    const logger = { warn: vi.fn() };
    const configure = (unlisted: readonly string[]) => createConfigResolvedHook({ extensions: { unlisted } } as XaendarPluginState).call({} as MinimalPluginContextWithoutEnvironment, { command: 'build', build: {}, logger } as unknown as ResolvedConfig);
    configure([]);
    configure(['icons']);
    configure(['icons']);

    expect(logger.warn.mock.calls).toEqual([[expect.stringContaining('icons provides a compiler extension that is not loaded')]]);
  });

  it('gives each locale of an application holding them all its path below the base, unless the URLs do not tell it', () => {
    const run = (url: string | undefined, base: string): XaendarPluginState => {
      const state = { i18nRuntime: { options: { url }, locales: ['en', 'it'] } } as unknown as XaendarPluginState;
      createConfigResolvedHook(state).call({} as MinimalPluginContextWithoutEnvironment, { command: 'build', root: '/project', base, build: {} } as ResolvedConfig);
      return state;
    };

    expect(run(undefined, '/').i18nRuntime!.bases).toEqual({ en: '/en/', it: '/it/' });
    expect(run('prefix', 'https://cdn.example.com/app/').i18nRuntime!.bases).toEqual({ en: '/app/en/', it: '/app/it/' });
    expect(run('none', './').i18nRuntime!.bases).toBeUndefined();
    expect(() => run('prefix', './')).toThrow('The base of the project, "./", is relative');
  });

  it('registers the render of the server in the browser of the specs of Vitest only, which serves them, never in a build', () => {
    vi.stubEnv('VITEST', 'true');
    expect(resolveState('serve', 'lightningcss').specServerRender).toBe(true);
    // A spec building a library builds it as anywhere else
    expect(resolveState('build', 'lightningcss').specServerRender).toBe(false);

    vi.stubEnv('VITEST', '');
    expect(resolveState('serve', 'lightningcss').specServerRender).toBe(false);
  });
});
