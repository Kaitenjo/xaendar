import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { validateXaendarConfig } from './xaendar-config-validation.utils';

const PATH = '/projects/shop/xaendar.json';

/**
 * The spy of `console.error`, silenced.
 */
let error: MockInstance<typeof console.error>;

beforeEach(() => {
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('process.exit');
  });
  error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('validateXaendarConfig()', () => {
  it('returns a configuration whose fields hold values of their types, leaving the fields no command reads as they are', () => {
    const config = {
      name: 'shop',
      $schema: 42,
      customElements: ['sl-*'],
      compilerExtensions: ['@acme/xaendar-forms', './tools/compiler.js'],
      strictEvents: false,
      devtools: false,
      security: { urls: 'off', resourceUrls: 'warn', trustedOrigins: ['https://cdn.example.com'], rejectUnsafeBindings: true, future: 1 },
      styles: ['src/theme.css'],
      tokens: ['@acme/ui/tokens.css', 'src/tokens.css'],
      pwa: { pages: 'network', offline: 'offline.html', serverPaths: ['auth/**'], exclude: [], worker: 'src/push.ts', file: 'sw.js', remove: false },
      ssr: { entry: 'src/entry-server', prerender: [], origin: 'https://example.com', sitemap: 'https://example.com', redirects: '_redirects', csp: "default-src 'self'", outDir: 'dist/server', staticComponents: true },
      libs: { '@acme/ui': { root: 'libraries/ui', entry: 'src/index.ts', entries: { './testing': 'src/testing/index.ts' }, outDir: 'dist/ui', ssr: true, customElements: [], strictEvents: true, wrappers: ['angular', 'vue'] } },
      generate: { components: { style: 'scss' } },
      i18n: { sourceLocale: 'en', locales: { it: 'locale/messages.it.json', 'pt-BR': 'locale/messages.pt.json' }, source: 'locale/messages.json', missing: 'error' }
    };

    expect(validateXaendarConfig(config, PATH)).toBe(config);
    expect(validateXaendarConfig({ ssr: { entry: 'src/entry-server', prerender: true } }, PATH)).toEqual({ ssr: { entry: 'src/entry-server', prerender: true } });
    expect(validateXaendarConfig({ ssr: { entry: 'src/entry-server' }, libs: {}, generate: {} }, PATH)).toEqual({ ssr: { entry: 'src/entry-server' }, libs: {}, generate: {} });
    expect(validateXaendarConfig({ i18n: { sourceLocale: 'en' } }, PATH)).toEqual({ i18n: { sourceLocale: 'en' } });
    expect(validateXaendarConfig({ i18n: { sourceLocale: 'en', locales: {}, missing: 'ignore' } }, PATH)).toEqual({ i18n: { sourceLocale: 'en', locales: {}, missing: 'ignore' } });
    expect(error).not.toHaveBeenCalled();
  });

  it('accepts a service worker with the default options', () => {
    expect(validateXaendarConfig({ pwa: true }, PATH)).toEqual({ pwa: true });
  });

  it.each([
    [{ ssr: { entry: 'src/entry-server', prerender: '/about' } }, 'Invalid ssr.prerender', 'an array of strings, or true for every route of the table the entry exports'],
    [{ ssr: { entry: 'src/entry-server', prerender: false } }, 'Invalid ssr.prerender', 'an array of strings, or true for every route of the table the entry exports'],
    [{ ssr: { entry: 'src/entry-server', sitemap: 'https://example.com/shop/' } }, 'Invalid ssr.sitemap', 'the origin of the site, without path, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', sitemap: true } }, 'Invalid ssr.sitemap', 'the origin of the site, without path, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', origin: 'example.com' } }, 'Invalid ssr.origin', 'the origin of the site, without path, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', origin: 'https://example.com/' } }, 'Invalid ssr.origin', 'the origin of the site, without path, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', origin: 'https://example.com/shop' } }, 'Invalid ssr.origin', 'the origin of the site, without path, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', origin: 'ftp://example.com' } }, 'Invalid ssr.origin', 'the origin of the site, without path, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', origin: 1 } }, 'Invalid ssr.origin', 'the origin of the site, without path, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', redirects: true } }, 'Invalid ssr.redirects', 'one of "_redirects", "json"'],
    [{ ssr: { entry: 'src/entry-server', redirects: 'netlify' } }, 'Invalid ssr.redirects', 'one of "_redirects", "json"'],
    [{ styles: 'src/theme.css' }, 'Invalid styles', 'an array of strings'],
    [{ tokens: 'src/tokens.css' }, 'Invalid tokens', 'an array of the paths of stylesheets that are not empty, as ["@acme/ui/tokens.css", "src/tokens.css"]'],
    [{ tokens: [''] }, 'Invalid tokens', 'an array of the paths of stylesheets that are not empty, as ["@acme/ui/tokens.css", "src/tokens.css"]'],
    [{ customElements: ['sl-*', 1] }, 'Invalid customElements', 'an array of strings'],
    [{ compilerExtensions: '@acme/xaendar-forms' }, 'Invalid compilerExtensions', 'an array of the names of packages or of paths starting with "." that are not empty, as ["@acme/xaendar-forms", "./tools/compiler.js"]'],
    [{ compilerExtensions: ['@acme/xaendar-forms', 1] }, 'Invalid compilerExtensions', 'an array of the names of packages or of paths starting with "." that are not empty, as ["@acme/xaendar-forms", "./tools/compiler.js"]'],
    [{ compilerExtensions: [''] }, 'Invalid compilerExtensions', 'an array of the names of packages or of paths starting with "." that are not empty, as ["@acme/xaendar-forms", "./tools/compiler.js"]'],
    [{ strictEvents: 'false' }, 'Invalid strictEvents', 'true or false'],
    [{ devtools: 'off' }, 'Invalid devtools', 'true or false'],
    [{ pwa: 'yes' }, 'Invalid pwa', 'true, false or an object'],
    [{ pwa: { offline: '' } }, 'Invalid pwa.offline', 'a string that is not empty'],
    [{ pwa: { pages: 'server' } }, 'Invalid pwa.pages', '"shell" or "network"'],
    [{ pwa: { manifest: false } }, 'Invalid pwa.manifest', 'one of pages, offline, serverPaths, exclude, worker, file, remove'],
    [{ security: { urls: 'of' } }, 'Invalid security.urls', '"off", "warn" or "remove"'],
    [{ security: { rejectUnsafeBindings: null } }, 'Invalid security.rejectUnsafeBindings', 'true or false'],
    [{ security: true }, 'Invalid security', 'an object'],
    [{ ssr: { entry: 42 } }, 'Invalid ssr.entry', 'the path of a module, without its extension'],
    [{ ssr: { entry: '' } }, 'Invalid ssr.entry', 'the path of a module, without its extension'],
    [{ ssr: { entry: 'src/entry-server.ts' } }, 'Invalid ssr.entry', 'the path of a module, without its extension'],
    [{ ssr: { entry: 'src/entry-server.mjs' } }, 'Invalid ssr.entry', 'the path of a module, without its extension'],
    [{ ssr: { entry: 'src/entry-server.tsx' } }, 'Invalid ssr.entry', 'the path of a module, without its extension'],
    [{ libs: { '@acme/ui': { root: ' ' } } }, 'Invalid libs["@acme/ui"].root', 'a string that is not empty'],
    [{ ssr: [] }, 'Invalid ssr', 'an object'],
    [{ libs: { '@acme/ui': 'libraries/ui' } }, 'Invalid libs["@acme/ui"]', 'an object'],
    [{ libs: { '@acme/ui': { root: 'libraries/ui', ssr: 'true' } } }, 'Invalid libs["@acme/ui"].ssr', 'true or false'],
    [{ libs: { '@acme/ui': { root: 'libraries/ui', wrappers: 'vue' } } }, 'Invalid libs["@acme/ui"].wrappers', 'an array of "angular" and "vue"'],
    [{ libs: { '@acme/ui': { root: 'libraries/ui', wrappers: ['vue', 'react'] } } }, 'Invalid libs["@acme/ui"].wrappers', 'an array of "angular" and "vue"'],
    [{ libs: ['@acme/ui'] }, 'Invalid libs', 'an object'],
    [{ libs: { '@acme/ui': { root: 'libraries/ui', entries: ['src/testing/index.ts'] } } }, 'Invalid libs["@acme/ui"].entries', 'an object'],
    [{ libs: { '@acme/ui': { root: 'libraries/ui', entries: { './testing': '' } } } }, 'Invalid libs["@acme/ui"].entries["./testing"]', 'a string that is not empty'],
    [{ generate: { components: { style: 1 } } }, 'Invalid generate.components.style', 'one of "css", "scss", "sass", "less"'],
    [{ generate: { components: { style: 'stylus' } } }, 'Invalid generate.components.style', 'one of "css", "scss", "sass", "less"'],
    [{ generate: { components: null } }, 'Invalid generate.components', 'an object'],
    [{ i18n: 'en' }, 'Invalid i18n', 'an object'],
    [{ i18n: { sourceLocale: 'en_US' } }, 'Invalid i18n.sourceLocale', 'a BCP 47 language tag, as "en" or "pt-BR"'],
    [{ i18n: { sourceLocale: 1 } }, 'Invalid i18n.sourceLocale', 'a BCP 47 language tag, as "en" or "pt-BR"'],
    [{ i18n: { sourceLocale: 'en', locales: ['it'] } }, 'Invalid i18n.locales', 'an object'],
    [{ i18n: { sourceLocale: 'en', locales: { it: 'locale/messages.it' } } }, 'Invalid i18n.locales["it"]', 'the path of a JSON file relative to the folder of xaendar.json, as "locale/messages.it.json"'],
    [{ i18n: { sourceLocale: 'en', locales: { it: '.json' } } }, 'Invalid i18n.locales["it"]', 'the path of a JSON file relative to the folder of xaendar.json, as "locale/messages.it.json"'],
    [{ i18n: { sourceLocale: 'en', source: 4 } }, 'Invalid i18n.source', 'the path of a JSON file relative to the folder of xaendar.json, as "locale/messages.it.json"'],
    [{ i18n: { sourceLocale: 'en', missing: 'warn' } }, 'Invalid i18n.missing', '"error", "warning" or "ignore"'],
    [{ i18n: { sourceLocale: 'en', other: 1 } }, 'Invalid i18n.other', 'one of sourceLocale, locales, source, missing, mode, url'],
    [{ i18n: { sourceLocale: 'en', mode: 'dynamic' } }, 'Invalid i18n.mode', '"build" or "runtime"'],
    [{ i18n: { sourceLocale: 'en', mode: 'runtime', url: 'domain' } }, 'Invalid i18n.url', '"prefix" or "none"'],
    [{ i18n: { sourceLocale: 'en', locales: { it_IT: 'locale/messages.it.json' } } }, 'Invalid i18n.locales["it_IT"]', 'a key that is a BCP 47 language tag, as "it" or "pt-BR", not "it_IT"'],
    [{ i18n: { sourceLocale: 'en-us', locales: { 'en-US': 'locale/messages.it.json' } } }, 'Invalid i18n.locales["en-US"]', 'a language other than the source one, "en-US": its messages are the ones of the code, written to i18n.source'],
    [{ i18n: { sourceLocale: 'en', locales: { it: 'locale/a.json', IT: 'locale/b.json' } } }, 'Invalid i18n.locales["IT"]', 'a language written once, "it" is also i18n.locales["it"]'],
    [{ i18n: { sourceLocale: 'en', locales: { it: '../messages.it.json' } } }, 'Invalid i18n.locales["it"]', 'a path inside the folder of the project, as "locale/messages.it.json", not "../messages.it.json"'],
    [{ i18n: { sourceLocale: 'en', locales: { it: '/etc/messages.it.json' } } }, 'Invalid i18n.locales["it"]', 'a path inside the folder of the project, as "locale/messages.it.json", not "/etc/messages.it.json"'],
    [{ i18n: { sourceLocale: 'en', source: '../messages.json' } }, 'Invalid i18n.source', 'a path inside the folder of the project, as "locale/messages.en.json", not "../messages.json"'],
    [{ i18n: { sourceLocale: 'en', locales: { it: 'locale/messages.it.json', fr: './locale/../locale/messages.it.json' } } }, 'Invalid i18n.locales["fr"]', 'a file of its own, "./locale/../locale/messages.it.json" is the one of i18n.locales["it"]'],
    [{ i18n: { sourceLocale: 'en', locales: { it: 'locale/messages.en.json' } } }, 'Invalid i18n.locales["it"]', 'a file of its own, "locale/messages.en.json" is the one of i18n.source']
  ])('exits on %j, a field holding a value of another type, or one its field does not take', (config, problem, expected) => {
    expect(() => validateXaendarConfig(config, PATH)).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  ${problem} in ${PATH}: expected ${expected}.`);
  });

  it.each([
    [{ ssr: {} }, 'ssr.entry', 'the path of a module, without its extension'],
    [{ i18n: {} }, 'i18n.sourceLocale', 'a BCP 47 language tag, as "en" or "pt-BR"'],
    [{ libs: { '@acme/ui': { entry: 'src/index.ts' } } }, 'libs["@acme/ui"].root', 'a string that is not empty']
  ])('exits on %j, missing a field it requires', (config, field, expected) => {
    expect(() => validateXaendarConfig(config, PATH)).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  Missing ${field} in ${PATH}: expected ${expected}.`);
  });

  it.each([
    [undefined, { './testing': 'src/testing/index.ts', './forms': './src/forms.ts', './a/b': 'src/a/b/index.ts' }],
    [undefined, { './testing': '/projects/shop/libraries/ui/src/testing/index.ts' }],
    ['lib/index.ts', { './testing': 'lib/testing.ts' }],
    [undefined, { './testing.js': 'src/testing.ts', './forms.jsx': 'src/forms.ts' }],
    [undefined, { './testing.js': 'src/testing.js.ts', './forms.js': 'src/forms.js/index.ts', './data.json': 'src/data.json/index.ts' }],
    [undefined, { testing: 'src/harnesses/index.ts', './*': 'src/harnesses/index.ts', './testing/': 'src/harnesses/index.ts' }]
  ])('accepts, with the entry %j, the secondary entries %j, whose modules TypeScript finds by their paths, a JavaScript extension replaced by the one of TypeScript, leaving to the plugin a path that is not one of the exports', (entry, entries) => {
    const config = { libs: { '@acme/ui': Object.assign({ root: 'libraries/ui', entries }, entry && { entry }) } };

    expect(validateXaendarConfig(config, PATH)).toBe(config);
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, './testing', 'src/harnesses/index.ts', 'src/testing.ts or src/testing/index.ts', '@acme/ui/testing'],
    [undefined, './testing', 'src/testing/index.tsx', 'src/testing.ts or src/testing/index.ts', '@acme/ui/testing'],
    [undefined, './testing', 'testing/index.ts', 'src/testing.ts or src/testing/index.ts', '@acme/ui/testing'],
    [undefined, './testing/forms', 'src/testing/index.ts', 'src/testing/forms.ts or src/testing/forms/index.ts', '@acme/ui/testing/forms'],
    ['lib/index.ts', './testing', 'src/testing/index.ts', 'lib/testing.ts or lib/testing/index.ts', '@acme/ui/testing'],
    [undefined, './testing.js', 'src/testing/index.ts', 'src/testing.ts, src/testing.js.ts or src/testing.js/index.ts', '@acme/ui/testing.js'],
    [undefined, './testing.mjs', 'src/testing.ts', 'src/testing.mjs.ts or src/testing.mjs/index.ts', '@acme/ui/testing.mjs'],
    [undefined, './testing.cjs', 'src/testing.ts', 'src/testing.cjs.ts or src/testing.cjs/index.ts', '@acme/ui/testing.cjs'],
    [undefined, './testing.json', 'src/testing.ts', 'src/testing.json.ts or src/testing.json/index.ts', '@acme/ui/testing.json']
  ])('exits, with the entry %j, on the secondary entry %j whose module %j TypeScript does not find by its path, naming the modules it finds', (entry, exportPath, module, modules, specifier) => {
    const config = { libs: { '@acme/ui': Object.assign({ root: 'libraries/ui', entries: { [exportPath]: module } }, entry && { entry }) } };

    expect(() => validateXaendarConfig(config, PATH)).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(
      `✖  Invalid libs["@acme/ui"].entries["${exportPath}"] in ${PATH}: expected ${modules}, where the paths of tsconfig.json lead ${specifier} in the projects of the workspace.`
    );
  });

  it.each([[null], [[]], ['shop']])('exits on %j, which is not an object', config => {
    expect(() => validateXaendarConfig(config, PATH)).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  Invalid ${PATH}: expected an object.`);
  });
});
