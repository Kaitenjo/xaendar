import { dirname, extname, join, relative, resolve } from 'node:path';
import type { XaendarConfig } from '../../types/xaendar-config.type';
import { canonicalizeLocale, findI18nConfigProblem, isCatalogPath } from '../i18n-config/i18n-config.utils';
import { DEFAULT_LIBRARY_ENTRY } from '../library/library.utils';
import { isRedirectFormat, REDIRECT_FILES } from '../prerender-manifests/prerender-manifests.utils';
import { isStyle, STYLES } from '../style/style';

/**
 * What a field of `xaendar.json` may hold:
 * - `value`: a value its test accepts, described by `expected` in the error, which the object holding it may require;
 * - `object`: an object, whose fields follow their rules (the fields no rule names are left as they are, unless it is
 *   `closed`, which rejects them), or `true` or `false` in its place for a `boolean` one;
 * - `record`: an object keyed by any name, each value following the rule of `each`.
 */
type ConfigRule =
  | { readonly kind: 'value', readonly expected: string, readonly test: (value: unknown) => boolean, readonly required?: boolean }
  | { readonly kind: 'object', readonly fields: Readonly<Record<string, ConfigRule>>, readonly closed?: boolean, readonly boolean?: boolean }
  | { readonly kind: 'record', readonly each: ConfigRule };

/**
 * Tells whether a value is the origin of a site: an `http:` or `https:` URL holding nothing but its scheme, its host
 * and its port, written as an URL gives it back (no path, no last slash), so that a path is appended to it as it is.
 *
 * @param value - The value.
 * @returns Whether it is an origin.
 */
function isOrigin(value: unknown): boolean {
  const url = typeof value === 'string' ? URL.parse(value) : null;
  return !!url && (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
}

/**
 * Tells whether a value is a string holding a text: empty, a required field would be read as a path leading to the
 * project itself.
 *
 * @param value - The value.
 * @returns `true` for a string that is neither empty nor blank.
 */
const isFilled = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

const STRING: ConfigRule = { kind: 'value', expected: 'a string', test: value => typeof value === 'string' };
const REQUIRED_STRING: ConfigRule = { kind: 'value', expected: 'a string that is not empty', test: isFilled, required: true };
// The entry of the server is written without the extension of its module: `src/entry-server`
const SSR_ENTRY: ConfigRule = {
  kind: 'value',
  expected: 'the path of a module, without its extension',
  test: value => isFilled(value) && !/\.[cm]?[jt]sx?$/.test(value),
  required: true
};
const OPTIONAL_TEXT: ConfigRule = { ...REQUIRED_STRING, required: false };
const BOOLEAN: ConfigRule = { kind: 'value', expected: 'true or false', test: value => typeof value === 'boolean' };
/**
 * Tells whether a value is an array of strings.
 *
 * @param value - The value.
 * @returns `true` for an array holding only strings.
 */
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');
const STRINGS: ConfigRule = { kind: 'value', expected: 'an array of strings', test: isStrings };
// The compiler extensions of the project: the name of a package, or a path starting with `.` (`./tools/compiler.js`)
const COMPILER_EXTENSIONS: ConfigRule = {
  kind: 'value',
  expected: 'an array of the names of packages or of paths starting with "." that are not empty, as ["@acme/xaendar-forms", "./tools/compiler.js"]',
  test: value => isStrings(value) && value.every(item => item !== '')
};
// The stylesheets of the design tokens: a path of the project, or of a package
const TOKENS: ConfigRule = {
  kind: 'value',
  expected: 'an array of the paths of stylesheets that are not empty, as ["@acme/ui/tokens.css", "src/tokens.css"]',
  test: value => isStrings(value) && value.every(isFilled)
};
// The routes to prerender, or `true` for the route table of the entry
const PRERENDER: ConfigRule = {
  kind: 'value',
  expected: 'an array of strings, or true for every route of the table the entry exports',
  test: value => value === true || isStrings(value)
};
// The public origin of the site, given to the head of its pages and to the sitemap of the prerendered ones
const ORIGIN: ConfigRule = { kind: 'value', expected: 'the origin of the site, without path, as "https://example.com"', test: isOrigin };
// The format of the redirects of the prerendered routes, written for the host
const REDIRECTS: ConfigRule = {
  kind: 'value',
  expected: `one of ${Object.keys(REDIRECT_FILES).map(format => `"${format}"`).join(', ')}`,
  test: isRedirectFormat
};
const STYLE: ConfigRule = {
  kind: 'value',
  expected: `one of ${STYLES.map(style => `"${style}"`).join(', ')}`,
  test: value => typeof value === 'string' && isStyle(value)
};
// The language of the messages of the code, and the path of a catalog (a JSON file, relative to the project)
const LOCALE: ConfigRule = {
  kind: 'value',
  expected: 'a BCP 47 language tag, as "en" or "pt-BR"',
  test: value => typeof value === 'string' && canonicalizeLocale(value) !== undefined,
  required: true
};
const CATALOG_PATH: ConfigRule = {
  kind: 'value',
  expected: 'the path of a JSON file relative to the folder of xaendar.json, as "locale/messages.it.json"',
  test: isCatalogPath
};
// The catalog of a language, or the list of the ones its messages are looked for in
const CATALOG_PATHS: ConfigRule = {
  kind: 'value',
  expected: 'the path of a JSON file relative to the folder of xaendar.json, as "locale/messages.it.json", or a list of them',
  test: value => isCatalogPath(value) || (Array.isArray(value) && value.length > 0 && value.every(isCatalogPath))
};
const MISSING: ConfigRule = {
  kind: 'value',
  expected: '"error", "warning" or "ignore"',
  test: value => value === 'error' || value === 'warning' || value === 'ignore'
};
const I18N_MODE: ConfigRule = {
  kind: 'value',
  expected: '"build" or "runtime"',
  test: value => value === 'build' || value === 'runtime'
};
const I18N_URL: ConfigRule = {
  kind: 'value',
  expected: '"prefix" or "none"',
  test: value => value === 'prefix' || value === 'none'
};
// The frameworks the build of a library writes the wrappers of its elements for
const WRAPPERS: ConfigRule = {
  kind: 'value',
  expected: 'an array of "angular" and "vue"',
  test: value => Array.isArray(value) && value.every(item => item === 'angular' || item === 'vue')
};
const URL_SANITIZATION: ConfigRule = {
  kind: 'value',
  expected: '"off", "warn" or "remove"',
  test: value => value === 'off' || value === 'warn' || value === 'remove'
};

const PWA_PAGES: ConfigRule = {
  kind: 'value',
  expected: '"shell" or "network"',
  test: value => value === 'shell' || value === 'network'
};
// The service worker of the build: its options, or whether it is written with the default ones
const PWA: ConfigRule = {
  kind: 'object',
  closed: true,
  boolean: true,
  fields: { pages: PWA_PAGES, offline: OPTIONAL_TEXT, serverPaths: STRINGS, exclude: STRINGS, include: STRINGS, lazy: STRINGS, worker: OPTIONAL_TEXT, file: OPTIONAL_TEXT, remove: BOOLEAN }
};

/**
 * A path of the `exports` of a package a secondary entry may take: `./` followed by a path not ending with `/`, without
 * the `*` of the patterns. The Xaendar plugin refuses the others, with a message of its own.
 */
const SECONDARY_ENTRY_PATH = /^\.\/[^*]*[^*/]$/;

/**
 * The extensions of JavaScript an import may end with, mapped to the one of the module TypeScript finds in its place:
 * `@acme/ui/testing.js` leads to `src/testing.ts`, as the build writes `testing.js` beside `testing.d.ts` from it. Never
 * `.mjs` for `.mts` nor `.cjs` for `.cts`: the build names the entry after the module without its extension and writes
 * `b.js` beside `b.d.mts`, while the conditions of `./b.mjs` give `b.d.ts`, so a package built so would have no types.
 */
const TYPESCRIPT_EXTENSIONS: Readonly<Record<string, string>> = { '.js': '.ts', '.jsx': '.ts' };

/**
 * The fields of `xaendar.json` the commands and the Xaendar plugin read (see `XaendarConfig`).
 */
const XAENDAR_CONFIG: ConfigRule = {
  kind: 'object',
  fields: {
    customElements: STRINGS,
    compilerExtensions: COMPILER_EXTENSIONS,
    strictEvents: BOOLEAN,
    devtools: BOOLEAN,
    security: {
      kind: 'object',
      fields: { urls: URL_SANITIZATION, resourceUrls: URL_SANITIZATION, trustedOrigins: STRINGS, rejectUnsafeBindings: BOOLEAN }
    },
    styles: STRINGS,
    tokens: TOKENS,
    pwa: PWA,
    ssr: {
      kind: 'object',
      fields: { entry: SSR_ENTRY, prerender: PRERENDER, origin: ORIGIN, sitemap: ORIGIN, redirects: REDIRECTS, csp: STRING, outDir: STRING, staticComponents: BOOLEAN }
    },
    libs: {
      kind: 'record',
      each: {
        kind: 'object',
        fields: { root: REQUIRED_STRING, entry: STRING, entries: { kind: 'record', each: REQUIRED_STRING }, outDir: STRING, ssr: BOOLEAN, customElements: STRINGS, strictEvents: BOOLEAN, wrappers: WRAPPERS, tokens: TOKENS }
      }
    },
    generate: {
      kind: 'object',
      fields: { components: { kind: 'object', fields: { style: STYLE } } }
    },
    i18n: {
      kind: 'object',
      closed: true,
      fields: { sourceLocale: LOCALE, locales: { kind: 'record', each: CATALOG_PATHS }, source: CATALOG_PATH, missing: MISSING, mode: I18N_MODE, url: I18N_URL }
    }
  }
};

/**
 * Checks the content of a `xaendar.json` before any command reads it: each field the commands read holds a value of its
 * type (`"prerender": ["/"]`, never `"/"`) or one of its values (the style of the components), and `ssr` and each library
 * of `libs` declare the fields they require (`entry`, written without the extension of its module, and `root`), never
 * empty. The fields no command reads are left as they are. The module of each secondary entry of a library is the one
 * the paths of `tsconfig.json` lead its import to (see {@link checkSecondaryEntries}).
 *
 * @param config - The content of the file, as `JSON.parse` reads it.
 * @param path - The path of the file.
 * @returns The configuration.
 * @throws At the first field that does not, naming it and the file.
 */
export function validateXaendarConfig(config: unknown, path: string): XaendarConfig {
  checkField(config, XAENDAR_CONFIG, '', path);
  checkSecondaryEntries(config as XaendarConfig, path);
  checkI18n(config as XaendarConfig, path);
  return config as XaendarConfig;
}

/**
 * Checks that the module of each secondary entry of the libraries is the one TypeScript finds for its import in the
 * projects of the workspace: the paths of `tsconfig.json` lead `@acme/ui/*` to the folder of the entry (`src/*`) and the
 * ones of the libraries depending on it to its build, where the module keeps its path relative to that folder, so that
 * `@acme/ui/testing` is found only at `src/testing.ts` or `src/testing/index.ts`, and `@acme/ui/testing.js` also at
 * `src/testing.ts`, the module TypeScript finds in place of a JavaScript extension (see {@link TYPESCRIPT_EXTENSIONS});
 * the alias of the dev server would find any other module, but neither the type check nor the editor would. A path that
 * is not one of the `exports` is left to the Xaendar plugin, which refuses it.
 *
 * @param config - The content of the file, its fields of their types.
 * @param path - The path of the file.
 * @throws At the first module that is not, naming the modules it may be.
 */
function checkSecondaryEntries({ libs = {} }: XaendarConfig, path: string): void {
  const names = Object.keys(libs);
  for (let i = 0; i < names.length; i++) {
    const { root, entry = DEFAULT_LIBRARY_ENTRY, entries = {} } = libs[names[i]];
    const libraryRoot = resolve(dirname(path), root);
    const folder = dirname(resolve(libraryRoot, entry));
    const exportPaths = Object.keys(entries).filter(exportPath => SECONDARY_ENTRY_PATH.test(exportPath));
    for (let j = 0; j < exportPaths.length; j++) {
      const base = resolve(folder, exportPaths[j]);
      const modules = [`${base}.ts`, join(base, 'index.ts')];
      const extension = extname(base);
      if (Object.hasOwn(TYPESCRIPT_EXTENSIONS, extension)) {
        modules.unshift(`${base.slice(0, -extension.length)}${TYPESCRIPT_EXTENSIONS[extension]}`);
      }

      if (!modules.includes(resolve(libraryRoot, entries[exportPaths[j]]))) {
        const files = modules.map(module => relative(libraryRoot, module).replaceAll('\\', '/'));
        const field = `libs[${JSON.stringify(names[i])}].entries[${JSON.stringify(exportPaths[j])}]`;
        rejectField('Invalid', field, `${files.slice(0, -1).join(', ')} or ${files.at(-1)}, where the paths of tsconfig.json lead ${names[i]}${exportPaths[j].slice(1)} in the projects of the workspace`, path);
      }
    }
  }
}

/**
 * Checks the `i18n` section of a `xaendar.json`, whose fields hold values of their types: the tags of the languages are valid
 * and written once, none is the source language, and the catalogs are different files inside the folder of the project (see
 * `findI18nConfigProblem`).
 *
 * @param config - The content of the file, its fields of their types.
 * @param path - The path of the file.
 * @throws At the first field that is not right, naming it and the file.
 */
function checkI18n({ i18n }: XaendarConfig, path: string): void {
  const problem = i18n && findI18nConfigProblem(i18n, dirname(path));
  if (problem) {
    rejectField('Invalid', problem.field, problem.expected, path);
  }
}

/**
 * Checks a value of `xaendar.json` against its rule, and the values it holds against theirs.
 *
 * @param value - The value.
 * @param rule - Its rule.
 * @param field - The path of its field (`ssr.prerender`, `libs["@acme/ui"].root`), empty for the content of the file.
 * @param path - The path of the file.
 */
function checkField(value: unknown, rule: ConfigRule, field: string, path: string): void {
  if (rule.kind === 'value') {
    if (!rule.test(value)) {
      rejectField('Invalid', field, rule.expected, path);
    }

    return;
  }

  const orBoolean = rule.kind === 'object' && rule.boolean;
  if (orBoolean && typeof value === 'boolean') {
    return;
  }

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    rejectField('Invalid', field, orBoolean ? 'true, false or an object' : 'an object', path);
  }

  const object = value as Record<string, unknown>;
  if (rule.kind === 'record') {
    for (const key of Object.keys(object)) {
      checkField(object[key], rule.each, `${field}[${JSON.stringify(key)}]`, path);
    }

    return;
  }

  if (rule.closed) {
    const unknown = Object.keys(object).find(key => !Object.hasOwn(rule.fields, key));
    if (unknown !== undefined) {
      rejectField('Invalid', [field, unknown].filter(Boolean).join('.'), `one of ${Object.keys(rule.fields).join(', ')}`, path);
    }
  }

  for (const key of Object.keys(rule.fields)) {
    const fieldRule = rule.fields[key];
    const child = field ? `${field}.${key}` : key;
    if (Object.hasOwn(object, key)) {
      checkField(object[key], fieldRule, child, path);
    } else if (fieldRule.kind === 'value' && fieldRule.required) {
      rejectField('Missing', child, fieldRule.expected, path);
    }
  }
}

/**
 * Throws the error of a field of `xaendar.json`, whose message names the file and the field: a command prints it and ends,
 * the dev server running goes on without the change.
 *
 * @param problem - Whether the field holds a value of another type, or is missing.
 * @param field - The path of the field, empty for the content of the file.
 * @param expected - What the field holds.
 * @param path - The path of the file.
 * @throws The error.
 */
function rejectField(problem: 'Invalid' | 'Missing', field: string, expected: string, path: string): never {
  throw new Error(field ? `${problem} ${field} in ${path}: expected ${expected}.` : `Invalid ${path}: expected ${expected}.`);
}
