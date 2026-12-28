import { Features } from 'lightningcss';
import { writeFileSync } from 'node:fs';
import type { UserConfig } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTemporaryProject } from '../testing/temporary-project.testing';
import type { DesignTokensOptions } from '../types/design-tokens-options.type';
import { designTokens } from './design-tokens.plugin';

/**
 * The hooks of the plugin, called by hand.
 */
type Hooks = {
  readonly config: (config: UserConfig) => UserConfig,
  readonly configResolved: (config: object) => void,
  readonly configureServer: (server: object) => void,
  readonly transformIndexHtml: { readonly order: string, readonly handler: (html: string, context: { server?: object }) => Array<{ readonly attrs: { readonly href: string } }> },
  readonly watchChange: (path: string) => void,
  readonly buildEnd: (this: object, error?: Error) => void
};

describe('designTokens()', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /**
   * Creates the plugin and resolves the configuration of Vite.
   *
   * @param dir - The folder of the project.
   * @param options - The options of the plugin.
   * @param command - The command of Vite.
   * @param config - The configuration of the project.
   * @returns The hooks and what they warn about.
   */
  function start(dir: string, options: DesignTokensOptions, command: 'build' | 'serve' = 'build', config: UserConfig & { publicDir?: string } = {}): { readonly hooks: Hooks, readonly warn: ReturnType<typeof vi.fn> } {
    const hooks = designTokens(options) as unknown as Hooks;
    const warn = vi.fn();
    hooks.config({ root: dir, ...config });
    hooks.configResolved({ root: config.root ?? dir, publicDir: config.publicDir ?? '', command, logger: { warn } });
    return { hooks, warn };
  }

  /**
   * Ends a build.
   *
   * @param plugin - The plugin, from `start`.
   * @param consumer - Whether the build is the one of the browser.
   * @param error - The error of the build.
   * @returns What it warns about, the first line of each warning.
   */
  function end({ hooks, warn }: ReturnType<typeof start>, consumer = 'client', error?: Error): string[] {
    hooks.buildEnd.call({ environment: { config: { consumer } }, warn }, error);
    return warn.mock.calls.map(([message]) => message.split('\n')[0]);
  }

  it('leaves light-dark() as it is written, with what the project leaves', () => {
    const dir = createTemporaryProject({ 'tokens.css': '' });
    const { config } = designTokens({ tokens: ['tokens.css'], dir }) as unknown as Hooks;

    expect(config({ build: { outDir: 'out' } })).toEqual({ css: { lightningcss: { exclude: Features.LightDark } } });
    expect(config({ css: { lightningcss: { exclude: Features.Nesting } } })).toEqual({ css: { lightningcss: { exclude: Features.LightDark | Features.Nesting } } });
  });

  it('fails when a stylesheet of the tokens is missing', () => {
    expect(() => (designTokens({ tokens: ['none.css'] }) as unknown as Hooks).config({})).toThrow('Cannot find none.css, which the design tokens list');
  });

  it('links the stylesheets first in the page, by the URLs Vite reads', () => {
    const dir = createTemporaryProject({ 'app/tokens.css': '', 'ui/tokens.css': '' });
    const { hooks } = start(`${dir}/app`, { tokens: ['../ui/tokens.css', 'tokens.css'] });

    expect(hooks.transformIndexHtml.order).toBe('pre');
    expect(hooks.transformIndexHtml.handler('', {})).toEqual([
      { tag: 'link', attrs: { rel: 'stylesheet', href: `${dir}/ui/tokens.css` }, injectTo: 'head-prepend' },
      { tag: 'link', attrs: { rel: 'stylesheet', href: '/tokens.css' }, injectTo: 'head-prepend' }
    ]);
    expect(hooks.transformIndexHtml.handler('', { server: {} }).map(({ attrs }) => attrs.href)).toEqual([`/@fs${dir}/ui/tokens.css`, '/tokens.css']);
  });

  it('warns once the browser build ends, about the files of the root and of the other folders', () => {
    const wrong = 'a { x: var(--none) }';
    const dir = createTemporaryProject({ 'tokens.css': '', 'src/a.css': `\n${wrong}`, 'src/public/a.css': wrong, 'src/out/a.css': wrong, 'libs/ui/a.css': wrong, 'other/a.css': wrong });
    const options = { tokens: ['tokens.css'], dir, folders: ['libs/ui'] };
    const config = { root: `${dir}/src`, publicDir: `${dir}/src/public`, build: { outDir: 'out' } };

    expect(end(start(dir, options, 'build', config)).sort()).toEqual(['libs/ui/a.css:1:12', 'src/a.css:2:12']);
    expect(end(start(dir, options, 'build', config), 'server')).toEqual([]);
    expect(end(start(dir, options, 'build', config), 'client', new Error('failed'))).toEqual([]);
    expect(end(start(dir, options, 'serve', config))).toEqual([]);
  });

  it('warns in the dev server once a page is served and at each change, about what is new', () => {
    const dir = createTemporaryProject({ 'tokens.css': '', 'a.css': 'a { x: var(--none) }' });
    const { hooks, warn } = start(dir, { tokens: ['tokens.css'] }, 'serve');
    const add = vi.fn();
    const change = (css: string): void => {
      warn.mockClear();
      writeFileSync(`${dir}/a.css`, css);
      hooks.watchChange(`${dir}/a.css`);
      vi.runAllTimers();
    };
    hooks.configureServer({ watcher: { add } });
    expect(add).toHaveBeenCalledWith([`${dir}/tokens.css`]);

    change('a { x: var(--none) }');
    expect(warn).not.toHaveBeenCalled();

    hooks.transformIndexHtml.handler('', { server: {} });
    vi.runAllTimers();
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^\[design-tokens\] a\.css:1:12\nNothing declares --none/), { timestamp: true });

    change('a { x: var(--none) } b { x: var(--other) }');
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('--other'), { timestamp: true });

    change('');
    expect(warn).not.toHaveBeenCalled();
    change('a { x: var(--none) }');
    expect(warn).toHaveBeenCalledOnce();

    warn.mockClear();
    hooks.watchChange(`${dir}/b.css`);
    end({ hooks, warn });
    vi.runAllTimers();
    expect(warn).not.toHaveBeenCalled();
  });
});
