import { clearCompilerExtensionsCache } from '@xaendar/compiler';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { PluginContext } from 'rolldown';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CLIENT_STRATEGY, SERVER_STRATEGY } from '../../costants/plugin-strategies';
import type { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import type { XaendarPluginOptions } from '../../types/xaendar-plugin-options.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { createConfigHook } from '../config/config';
import { createLoadHook } from '../load/load';
import { createTransformIndexHtmlHook } from '../transform-index-html/transform-index-html';
import { createTemplateModuleSpecifier } from '../plugin-utils/plugin.utils';

/**
 * A page in two languages: a message, and the number the formatters write.
 */
const TEMPLATE = '<h1 i18n="Greeting@@home.greeting">Hello</h1>@plural (2, \'cart@@cart\') { @one { One item } @other { Many items } }';

/**
 * The `index.html` the build of the browser starts from.
 */
const INDEX = '<!DOCTYPE html><html><head><title>App</title></head><body><!--xd-ssr--></body></html>';

/**
 * Temporary directory holding the fixture project.
 */
let root: string;

beforeAll(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-plugin-locales-'))));
  const files: Record<string, unknown> = {
    'app/package.json': { name: 'app', dependencies: { '@xaendar/i18n': '^1.0.0' } },
    'app/node_modules/@xaendar/i18n/package.json': { name: '@xaendar/i18n', xaendar: { compilerExtension: './compiler.js' } },
    'app/node_modules/@xaendar/i18n/compiler.js': 'export { default } from \'@xaendar/i18n/compiler\';\n'
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${root}/${path}`), { recursive: true });
    writeFileSync(`${root}/${path}`, typeof content === 'string' ? content : JSON.stringify(content));
  }
});

afterEach(() => {
  clearCompilerExtensionsCache();
  vi.restoreAllMocks();
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * What a build of one locale of the fixture project gives.
 */
type LocaleBuildResult = {
  /**
   * The code of the module of the template for the browser.
   */
  readonly code: string;
  /**
   * The `index.html` the build writes.
   */
  readonly html: string;
  /**
   * The constants the build defines.
   */
  readonly define: Record<string, string>;
};

/**
 * Builds the fixture project in a locale as Vite does through the plugin: its `config` hook (loading the extension and
 * reading the option), its `transformIndexHtml` hook, and the loading of the module of its template.
 *
 * @param i18n - The `i18n` option of the plugin.
 * @param base - The `base` of the build, as `xd build` gives it.
 * @returns What the build gives.
 */
async function buildLocale(i18n: NonNullable<XaendarPluginOptions['i18n']>, base: string): Promise<LocaleBuildResult> {
  vi.spyOn(process, 'cwd').mockReturnValue(`${root}/app`);
  const template = `${root}/app/src/foo.xd.component.html`;
  const read = (path: string) => (path === template ? TEMPLATE : undefined);
  const state = {
    host: { fileExists: (path: string) => read(path) !== undefined, readFile: read } as unknown as NodeCompilerHost,
    compilerOptions: {},
    projectFileNames: [],
    customElements: [],
    strictEvents: true,
    security: {},
    styles: [],
    minifyStyles: false,
    isBuild: true,
    root: `${root}/app`,
    staticReport: false,
    logInfo: vi.fn(),
    setLogger: vi.fn(),
    logError: vi.fn(),
    strategies: { client: CLIENT_STRATEGY, server: SERVER_STRATEGY },
    compilerExtensionNames: [],
    extensionOptions: { '@xaendar/i18n': i18n },
    i18n
  } as unknown as XaendarPluginState;
  const config = await (createConfigHook(state) as unknown as (config: object, env: { mode: string }) => Promise<{ define: Record<string, string> }>)({ base }, { mode: 'production' });
  const ctx = { addWatchFile: vi.fn(), error: (message: string) => { throw new Error(message); }, warn: vi.fn(), environment: { name: 'client', config: { consumer: 'client' } } } as unknown as PluginContext;
  const id = `\0${createTemplateModuleSpecifier(template, [])}`;
  const { code } = await createLoadHook(state).call(ctx, id, { rawId: id, attributes: {} }) as { code: string };
  const html = (createTransformIndexHtmlHook(state) as unknown as (html: string, context: object) => string)(INDEX, { path: '/index.html' });
  return { code, html, define: config.define };
}

describe('the builds of a project in two locales', () => {
  it('shows the messages before their translations with `pseudo`', async () => {
    const { code } = await buildLocale({ locale: 'en', pseudo: true }, '/');

    expect(code).toContain('[Héllö~~]');
    expect(code).toContain('[Màñý îtémš~~~~]');
  });

  it('writes the messages of each locale into its bundle, its lang, its dir and its base into its index.html', async () => {
    const english = await buildLocale({ locale: 'en' }, '/en/');
    const arabic = await buildLocale({ locale: 'ar', catalog: { 'home.greeting': 'مرحبا', cart: '{INTERPOLATION, plural, one {عنصر واحد} other {عناصر كثيرة}}' } }, '/ar/');

    expect(english.code).toContain('Hello');
    expect(english.code).toContain('Many items');
    expect(english.code).not.toContain('مرحبا');
    expect(arabic.code).toContain('مرحبا');
    expect(arabic.code).not.toContain('Hello');
    expect(english.html).toBe('<!DOCTYPE html><html lang="en" dir="ltr"><head><base href="/en/"><title>App</title></head><body><!--xd-ssr--></body></html>');
    expect(arabic.html).toBe('<!DOCTYPE html><html lang="ar" dir="rtl"><head><base href="/ar/"><title>App</title></head><body><!--xd-ssr--></body></html>');
  });

  it('defines the locale, its direction and its base for the code reading them, and keeps the path of a base given as a URL', async () => {
    const { define } = await buildLocale({ locale: 'it' }, 'https://cdn.example.com/app/it/');

    expect(JSON.parse(define.__XAENDAR_I18N__)).toEqual({ locale: 'it', dir: 'ltr', base: '/app/it/' });
  });
});
