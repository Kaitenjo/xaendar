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
      strictEvents: false,
      security: { urls: 'off', resourceUrls: 'warn', trustedOrigins: ['https://cdn.example.com'], rejectUnsafeBindings: true, future: 1 },
      styles: ['src/theme.css'],
      ssr: { entry: 'src/entry-server', prerender: [], origin: 'https://example.com', sitemap: 'https://example.com', redirects: '_redirects', csp: "default-src 'self'", outDir: 'dist/server', staticComponents: true },
      libs: { '@acme/ui': { root: 'libraries/ui', entry: 'src/index.ts', entries: { './testing': 'src/testing/index.ts' }, outDir: 'dist/ui', ssr: true, customElements: [], strictEvents: true } },
      generate: { components: { style: 'scss' } }
    };

    expect(validateXaendarConfig(config, PATH)).toBe(config);
    expect(validateXaendarConfig({ ssr: { entry: 'src/entry-server', prerender: true } }, PATH)).toEqual({ ssr: { entry: 'src/entry-server', prerender: true } });
    expect(validateXaendarConfig({ ssr: { entry: 'src/entry-server' }, libs: {}, generate: {} }, PATH)).toEqual({ ssr: { entry: 'src/entry-server' }, libs: {}, generate: {} });
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    [{ ssr: { entry: 'src/entry-server', prerender: '/about' } }, 'Invalid ssr.prerender', 'an array of strings, or true for every route of the table the entry exports'],
    [{ ssr: { entry: 'src/entry-server', prerender: false } }, 'Invalid ssr.prerender', 'an array of strings, or true for every route of the table the entry exports'],
    [{ ssr: { entry: 'src/entry-server', sitemap: 'example.com' } }, 'Invalid ssr.sitemap', 'the URL of the site, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', sitemap: true } }, 'Invalid ssr.sitemap', 'the URL of the site, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', origin: 'example.com' } }, 'Invalid ssr.origin', 'the origin of the site, without path, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', origin: 'https://example.com/' } }, 'Invalid ssr.origin', 'the origin of the site, without path, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', origin: 'https://example.com/shop' } }, 'Invalid ssr.origin', 'the origin of the site, without path, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', origin: 'ftp://example.com' } }, 'Invalid ssr.origin', 'the origin of the site, without path, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', origin: 1 } }, 'Invalid ssr.origin', 'the origin of the site, without path, as "https://example.com"'],
    [{ ssr: { entry: 'src/entry-server', redirects: true } }, 'Invalid ssr.redirects', 'one of "_redirects", "json"'],
    [{ ssr: { entry: 'src/entry-server', redirects: 'netlify' } }, 'Invalid ssr.redirects', 'one of "_redirects", "json"'],
    [{ styles: 'src/theme.css' }, 'Invalid styles', 'an array of strings'],
    [{ customElements: ['sl-*', 1] }, 'Invalid customElements', 'an array of strings'],
    [{ strictEvents: 'false' }, 'Invalid strictEvents', 'true or false'],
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
    [{ libs: ['@acme/ui'] }, 'Invalid libs', 'an object'],
    [{ libs: { '@acme/ui': { root: 'libraries/ui', entries: ['src/testing/index.ts'] } } }, 'Invalid libs["@acme/ui"].entries', 'an object'],
    [{ libs: { '@acme/ui': { root: 'libraries/ui', entries: { './testing': '' } } } }, 'Invalid libs["@acme/ui"].entries["./testing"]', 'a string that is not empty'],
    [{ generate: { components: { style: 1 } } }, 'Invalid generate.components.style', 'one of "css", "scss", "sass", "less"'],
    [{ generate: { components: { style: 'stylus' } } }, 'Invalid generate.components.style', 'one of "css", "scss", "sass", "less"'],
    [{ generate: { components: null } }, 'Invalid generate.components', 'an object']
  ])('exits on %j, a field holding a value of another type, or one its field does not take', (config, problem, expected) => {
    expect(() => validateXaendarConfig(config, PATH)).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  ${problem} in ${PATH}: expected ${expected}.`);
  });

  it.each([
    [{ ssr: {} }, 'ssr.entry', 'the path of a module, without its extension'],
    [{ libs: { '@acme/ui': { entry: 'src/index.ts' } } }, 'libs["@acme/ui"].root', 'a string that is not empty']
  ])('exits on %j, missing a field it requires', (config, field, expected) => {
    expect(() => validateXaendarConfig(config, PATH)).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  Missing ${field} in ${PATH}: expected ${expected}.`);
  });

  it.each([[null], [[]], ['shop']])('exits on %j, which is not an object', config => {
    expect(() => validateXaendarConfig(config, PATH)).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  Invalid ${PATH}: expected an object.`);
  });
});
