import type { XaendarConfig } from '../../types/xaendar-config.type';
import { isRedirectFormat, isSiteUrl, REDIRECT_FILES } from '../prerender-manifests/prerender-manifests.utils';
import { isStyle, STYLES } from '../style/style';

/**
 * What a field of `xaendar.json` may hold:
 * - `value`: a value its test accepts, described by `expected` in the error, which the object holding it may require;
 * - `object`: an object, whose fields follow their rules (the fields no rule names are left as they are);
 * - `record`: an object keyed by any name, each value following the rule of `each`.
 */
type ConfigRule =
  | { readonly kind: 'value', readonly expected: string, readonly test: (value: unknown) => boolean, readonly required?: boolean }
  | { readonly kind: 'object', readonly fields: Readonly<Record<string, ConfigRule>> }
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
const BOOLEAN: ConfigRule = { kind: 'value', expected: 'true or false', test: value => typeof value === 'boolean' };
/**
 * Tells whether a value is an array of strings.
 *
 * @param value - The value.
 * @returns `true` for an array holding only strings.
 */
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');
const STRINGS: ConfigRule = { kind: 'value', expected: 'an array of strings', test: isStrings };
// The routes to prerender, or `true` for the route table of the entry
const PRERENDER: ConfigRule = {
  kind: 'value',
  expected: 'an array of strings, or true for every route of the table the entry exports',
  test: value => value === true || isStrings(value)
};
// The URL of the site the sitemap of the prerendered pages is written for
const SITEMAP: ConfigRule = { kind: 'value', expected: 'the URL of the site, as "https://example.com"', test: isSiteUrl };
// The public origin of the site, given to the head of its pages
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
const URL_SANITIZATION: ConfigRule = {
  kind: 'value',
  expected: '"off", "warn" or "remove"',
  test: value => value === 'off' || value === 'warn' || value === 'remove'
};

/**
 * The fields of `xaendar.json` the commands and the Xaendar plugin read (see `XaendarConfig`).
 */
const XAENDAR_CONFIG: ConfigRule = {
  kind: 'object',
  fields: {
    customElements: STRINGS,
    strictEvents: BOOLEAN,
    security: {
      kind: 'object',
      fields: { urls: URL_SANITIZATION, resourceUrls: URL_SANITIZATION, trustedOrigins: STRINGS, rejectUnsafeBindings: BOOLEAN }
    },
    styles: STRINGS,
    ssr: {
      kind: 'object',
      fields: { entry: SSR_ENTRY, prerender: PRERENDER, origin: ORIGIN, sitemap: SITEMAP, redirects: REDIRECTS, csp: STRING, outDir: STRING, staticComponents: BOOLEAN }
    },
    libs: {
      kind: 'record',
      each: {
        kind: 'object',
        fields: { root: REQUIRED_STRING, entry: STRING, entries: { kind: 'record', each: REQUIRED_STRING }, outDir: STRING, ssr: BOOLEAN, customElements: STRINGS, strictEvents: BOOLEAN }
      }
    },
    generate: {
      kind: 'object',
      fields: { components: { kind: 'object', fields: { style: STYLE } } }
    }
  }
};

/**
 * Checks the content of a `xaendar.json` before any command reads it: each field the commands read holds a value of its
 * type (`"prerender": ["/"]`, never `"/"`) or one of its values (the style of the components), and `ssr` and each library
 * of `libs` declare the fields they require (`entry`, written without the extension of its module, and `root`), never
 * empty. The fields no command reads are left as they are.
 *
 * Exits the process with code `1` at the first field that does not, naming it and the file.
 *
 * @param config - The content of the file, as `JSON.parse` reads it.
 * @param path - The path of the file.
 * @returns The configuration.
 */
export function validateXaendarConfig(config: unknown, path: string): XaendarConfig {
  checkField(config, XAENDAR_CONFIG, '', path);
  return config as XaendarConfig;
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
      exitOnField('Invalid', field, rule.expected, path);
    }

    return;
  }

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    exitOnField('Invalid', field, 'an object', path);
  }

  const object = value as Record<string, unknown>;
  if (rule.kind === 'record') {
    for (const key of Object.keys(object)) {
      checkField(object[key], rule.each, `${field}[${JSON.stringify(key)}]`, path);
    }

    return;
  }

  for (const key of Object.keys(rule.fields)) {
    const fieldRule = rule.fields[key];
    const child = field ? `${field}.${key}` : key;
    if (Object.hasOwn(object, key)) {
      checkField(object[key], fieldRule, child, path);
    } else if (fieldRule.kind === 'value' && fieldRule.required) {
      exitOnField('Missing', child, fieldRule.expected, path);
    }
  }
}

/**
 * Prints the error of a field of `xaendar.json` and exits the process with code `1`.
 *
 * @param problem - Whether the field holds a value of another type, or is missing.
 * @param field - The path of the field, empty for the content of the file.
 * @param expected - What the field holds.
 * @param path - The path of the file.
 */
function exitOnField(problem: 'Invalid' | 'Missing', field: string, expected: string, path: string): never {
  console.error(field ? `✖  ${problem} ${field} in ${path}: expected ${expected}.` : `✖  Invalid ${path}: expected ${expected}.`);
  process.exit(1);
}
