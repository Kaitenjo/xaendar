import { Features } from 'lightningcss';
import { EventEmitter } from 'node:events';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { UserConfig } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DesignTokenProject } from '../models/design-token-project/design-token-project.model';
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
  readonly resolveId: { readonly filter: { readonly id: RegExp }, readonly handler: () => string },
  readonly load: { readonly filter: { readonly id: RegExp }, readonly handler: () => { readonly code: string } },
  readonly transform: { readonly filter: { readonly id: RegExp }, readonly handler: (code: string, id: string) => void },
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
    hooks.configResolved({ root: dir, publicDir: '', command, logger: { warn }, ...config, build: { outDir: 'dist', ...config.build } });
    return { hooks, warn };
  }

  /**
   * Starts the dev server.
   *
   * @param hooks - The hooks of the plugin.
   * @returns What asks the server for a file, by the types it accepts, answered with a status, and the watcher.
   */
  function serve(hooks: Hooks): { readonly request: (accept?: string, statusCode?: number) => void, readonly add: ReturnType<typeof vi.fn> } {
    const use = vi.fn();
    const add = vi.fn();
    hooks.configureServer({ watcher: { add }, middlewares: { use } });
    return {
      add,
      request: (accept, statusCode = 200) => {
        const response = Object.assign(new EventEmitter(), { statusCode });
        const next = vi.fn();
        use.mock.calls[0][0]({ headers: { accept } }, response, next);
        expect(next).toHaveBeenCalledOnce();
        response.emit('finish');
        vi.runAllTimers();
      }
    };
  }

  /**
   * Ends a build whose page links the tokens.
   *
   * @param plugin - The plugin, from `start`.
   * @param consumer - Whether the build is the one of the browser.
   * @param error - The error of the build.
   * @returns What it warns about, the first line of each warning.
   */
  function end({ hooks, warn }: ReturnType<typeof start>, consumer = 'client', error?: Error): string[] {
    hooks.transformIndexHtml.handler('', {});
    return endWithoutPage({ hooks, warn }, consumer, error);
  }

  /**
   * Ends a build in which Vite reads no `index.html`.
   *
   * @param plugin - The plugin, from `start`.
   * @param consumer - Whether the build is the one of the browser.
   * @param error - The error of the build.
   * @returns What it warns about, the first line of each warning.
   */
  function endWithoutPage({ hooks, warn }: ReturnType<typeof start>, consumer = 'client', error?: Error): string[] {
    hooks.buildEnd.call({ environment: { config: { consumer } }, warn }, error);
    return warn.mock.calls.map(([message]) => message.split('\n')[0]);
  }

  it('gives the module importing the stylesheets, for the pages with no index.html', () => {
    const dir = createTemporaryProject({ 'tokens.css': '', 'src/tokens.scss': '' });
    const { resolveId, load } = start(dir, { tokens: ['tokens.css', 'src/tokens.scss'] }).hooks;

    expect(['virtual:design-tokens.css', resolveId.handler(), 'src/tokens.css'].map(id => resolveId.filter.id.test(id))).toEqual([true, true, false]);
    expect(load.filter.id.test(resolveId.handler())).toBe(true);
    expect(load.handler().code).toBe(`import "${dir}/tokens.css";\nimport "${dir}/src/tokens.scss";\n`);
  });

  it('warns when no page loads the tokens', () => {
    const files = { 'src/_tokens.scss': '@use "colors";', 'src/colors.scss': '', 'index.html': '' };
    const options = { tokens: ['src/_tokens.scss', 'src/colors.scss'] };
    const unloaded = 'No page loads the design tokens: Vite links them only to a page it reads from an index.html. Write import \'virtual:design-tokens.css\'; in the layout of the pages.';
    const build = (added: Readonly<Record<string, string>> = {}, config: Parameters<typeof start>[3] = {}): string[] => endWithoutPage(start(createTemporaryProject({ ...files, ...added }), options, 'build', config));

    expect(build()).toEqual([unloaded]);
    expect(build({ 'src/a.astro': 'import "virtual:design-tokens.css";' })).toEqual([]);
    expect(build({ 'src/a.scss': '@use "~styles/tokens";' })).toEqual([]);
    expect(build({ 'src/a.svelte': 'import colors from "$lib/colors.scss?url";' })).toEqual([]);
    expect(build({}, { build: { lib: { entry: 'src/a.ts' } } })).toEqual([]);
    expect(end(start(createTemporaryProject(files), options))).toEqual([]);
  });

  it('takes the tokens for loaded when Vite reads one as a module, whoever imports it', () => {
    const dir = createTemporaryProject({ 'tokens.css': '' });
    const build = (id: string): string[] => {
      const plugin = start(dir, { tokens: ['tokens.css'] });
      const { filter, handler } = plugin.hooks.transform;
      expect(filter.id.test(id)).toBe(true);
      handler('', id);
      return endWithoutPage(plugin);
    };

    expect(build(`${dir}/tokens.css`)).toEqual([]);
    expect(build(`${dir}/tokens.css?url`)).toEqual([]);
    expect(build(`${dir}/other.css`)).toHaveLength(1);
  });

  it('warns in the dev server once a page the plugin does not link the tokens to is written', () => {
    const project = { 'tokens.css': '', 'a.css': 'a { x: var(--none) }' };
    const { hooks, warn } = start(createTemporaryProject(project), { tokens: ['tokens.css'] }, 'serve');
    const { request } = serve(hooks);
    request();
    request('text/css');
    request('text/html', 404);
    expect(warn).not.toHaveBeenCalled();

    request('text/html,*/*');
    request('text/html,*/*');
    expect(warn.mock.calls.map(([message]) => message.split('\n')[0].slice(0, 51))).toEqual(['[design-tokens] No page loads the design tokens: Vi', '[design-tokens] a.css:1:12']);

    // Vite links them to the page of the project, which may be another one
    const other = start(createTemporaryProject({ ...project, 'index.html': '' }), { tokens: ['tokens.css'] }, 'serve');
    serve(other.hooks).request('text/html');
    expect(other.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('a.css:1:12'), { timestamp: true });
  });

  it('leaves light-dark() as it is written, with what the project leaves', () => {
    const { config } = designTokens({ tokens: ['tokens.css'] }) as unknown as Hooks;

    expect(config({})).toEqual({ css: { lightningcss: { exclude: Features.LightDark } } });
    expect(config({ css: { lightningcss: { exclude: Features.Nesting } } })).toEqual({ css: { lightningcss: { exclude: Features.LightDark | Features.Nesting } } });
  });

  it('fails when a stylesheet of the tokens is missing', () => {
    expect(() => start(createTemporaryProject({}), { tokens: ['none.css'] })).toThrow('Cannot find none.css, which the design tokens list');
  });

  it('links the stylesheets first in the page, by the URLs Vite reads', () => {
    const dir = createTemporaryProject({ 'app/tokens.css': '', 'ui/tokens.css': '' });
    const { hooks } = start(`${dir}/app`, { tokens: ['../ui/tokens.css', 'tokens.css'] });

    expect(hooks.transformIndexHtml.order).toBe('pre');
    expect(hooks.transformIndexHtml.handler('', {})).toEqual([
      { tag: 'link', attrs: { rel: 'stylesheet', href: `${dir}/ui/tokens.css` }, injectTo: 'head-prepend' },
      { tag: 'link', attrs: { rel: 'stylesheet', href: '/tokens.css' }, injectTo: 'head-prepend' }
    ]);
    expect(hooks.transformIndexHtml.handler('', { server: {} }).map(({ attrs }) => attrs.href)).toEqual([join('/@fs', dir, 'ui/tokens.css').replaceAll('\\', '/'), '/tokens.css']);
  });

  it('warns once the browser build ends, about the files of the root and of the other folders', () => {
    const wrong = 'a { x: var(--none) }';
    const dir = createTemporaryProject({ 'tokens.css': '', 'src/a.css': `\n${wrong}`, 'src/public/a.css': wrong, 'src/out/a.css': wrong, 'libs/ui/a.css': wrong, 'other/a.css': wrong });
    const options = { tokens: ['tokens.css'], dir, folders: ['libs/ui'] };
    const config = { root: `${dir}/src`, publicDir: `${dir}/src/public`, build: { outDir: 'out' } };

    expect(end(start(dir, options, 'build', config)).sort()).toEqual([`${join('libs/ui/a.css')}:1:12`, `${join('src/a.css')}:2:12`]);
    expect(end(start(dir, options, 'build', config), 'server')).toEqual([]);
    expect(end(start(dir, options, 'build', config), 'client', new Error('failed'))).toEqual([]);
    expect(end(start(dir, options, 'serve', config))).toEqual([]);
  });

  it('checks and watches a folder out of the one of the project, whose names the project reads', () => {
    const dir = createTemporaryProject({ 'app/tokens.css': ':root { --app-accent: red }', 'app/a.css': 'a { color: var(--ui-ink) }', 'app/lib/a.css': '', 'ui/a.css': ':root { --ui-ink: navy } a { color: var(--app-acent) }' });
    const plugin = start(`${dir}/app`, { tokens: ['tokens.css'], folders: ['../ui', 'lib'] });
    const { add } = serve(plugin.hooks);

    expect(end(plugin)).toEqual([`${join('../ui/a.css')}:1:41`]);
    expect(add).toHaveBeenCalledExactlyOnceWith([`${dir}/app/tokens.css`, `${dir}/ui`]);
  });

  it('checks the root of Vite when the folder of the project does not hold it', () => {
    const dir = createTemporaryProject({ 'design/tokens.css': '', 'app/a.css': 'a { color: var(--none) }' });

    expect(end(start(`${dir}/app`, { tokens: ['tokens.css'], dir: `${dir}/design` }))).toEqual([`${join('../app/a.css')}:1:16`]);
  });

  it('warns about a folder it cannot find', () => {
    const dir = createTemporaryProject({ 'tokens.css': '', 'ui/a.css': '' });

    expect(end(start(dir, { tokens: ['tokens.css'], folders: ['ui', '../none'] }))).toEqual([`Cannot find the folder ../none, whose design tokens are to be checked: write its path from ${dir}.`]);
  });

  it('warns about a name removed and still read, whose old value is in a copy left out', () => {
    const old = ':root { --app-old: red }';
    const dir = createTemporaryProject({ 'tokens.css': '', 'a.css': 'a { color: var(--app-old) }', 'build/a.css': old, 'storybook-static/a.css': old, 'android/assets/a.css': old });
    const tokens = ['tokens.css'];

    expect(end(start(dir, { tokens }))).toEqual([]);
    expect(end(start(dir, { tokens, exclude: ['android', 'ios'] }))).toEqual(['a.css:1:16']);
    expect(end(start(dir, { tokens, exclude: ['android/**', '[slug]'] }))).toEqual([`Cannot leave out android/**: exclude takes the paths of folders and files from ${dir}, not patterns.`]);
  });

  it('says nothing of a file deleted while the project is checked', () => {
    const dir = createTemporaryProject({ 'tokens.css': '', 'a.css': 'a { x: var(--none) }', 'b.css': 'a { x: var(--none) }' });
    vi.spyOn(DesignTokenProject.prototype, 'readText').mockReturnValueOnce(undefined);

    expect(end(start(dir, { tokens: ['tokens.css'] }))).toEqual([expect.stringMatching(/^[ab]\.css:1:12$/)]);
  });

  it('warns, and does not fail, when the check does', () => {
    const dir = createTemporaryProject({ 'tokens.css': '' });
    vi.spyOn(DesignTokenProject.prototype, 'variables', 'get').mockImplementationOnce(() => {
      throw new Error('broken');
    });

    expect(end(start(dir, { tokens: ['tokens.css'] }))).toEqual(['The custom properties cannot be checked: Error: broken']);
  });

  it('warns in the dev server once a page is served and at each change, about what is new', () => {
    const dir = createTemporaryProject({ 'tokens.css': '', 'a.css': 'a { x: var(--none) }' });
    const { hooks, warn } = start(dir, { tokens: ['tokens.css'] }, 'serve');
    const { add } = serve(hooks);
    const change = (css: string): void => {
      warn.mockClear();
      writeFileSync(`${dir}/a.css`, css);
      hooks.watchChange(`${dir}/a.css`);
      vi.runAllTimers();
    };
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
