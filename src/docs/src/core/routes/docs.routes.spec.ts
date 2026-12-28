import type { Route } from '@xaendar/router';
import ts from 'typescript';
import { afterEach, describe, expect, it } from 'vitest';
import { API, symbolPath } from '../../pages/reference/api/api.data';
import { startDocs, stopDocs, type DocsRoot } from '../../testing/docs-root';
import { apiTextsOf } from '../i18n/api-texts';
import { LANGS } from '../i18n/lang.utils';
import { messagesOf } from '../i18n/messages';
import { loadFirstPage, loadPageOf, pageLoader, prerenderParams, routes, SITE_ORIGIN } from './docs.routes';
import { PAGES } from './routes';

/**
 * The folder of the sources of the site, below which the specs run.
 */
const SOURCES = ts.sys.resolvePath(`${ts.sys.getCurrentDirectory()}/${ts.sys.fileExists(`${ts.sys.getCurrentDirectory()}/src/bootstrap.ts`) ? 'src' : '.'}`);

/**
 * The paths of every page of the site below a language: the home page, the pages of the navigation, the symbols.
 */
const PATHS = new Set(['', ...PAGES.map(page => page.path), ...API.flatMap(apiPackage => apiPackage.symbols.map(symbol => symbolPath(apiPackage.name, symbol.name)))]);

/**
 * Lists the patterns of a table, from the root, as `xd prerender` keys them.
 */
function patternsOf(table: readonly Route[], parent = ''): string[] {
  return table.flatMap(route => {
    const pattern = route.path ? `${parent}/${route.path}` : parent;
    return [pattern || '/', ...'children' in route && route.children ? patternsOf(route.children, pattern) : []];
  });
}

/**
 * Reads the head of the document: its language, its links and the metas the router writes.
 */
function head(): { lang: string; title: string; links: string[]; meta: Record<string, string> } {
  return {
    lang: document.documentElement.lang,
    title: document.title,
    links: [...document.head.querySelectorAll('link')].map(link => `${link.rel}${link.hreflang ? ` ${link.hreflang}` : ''} ${link.href}`),
    meta: Object.fromEntries([...document.head.querySelectorAll('meta')].map(meta => [meta.name || meta.getAttribute('property'), meta.content]))
  };
}

describe('the routes of the site', { timeout: 30_000 }, () => {
  let docs: DocsRoot | undefined;

  // the router of each spec writes only its own links and metas: the ones of the spec before are removed with it
  afterEach(() => {
    if (docs) {
      stopDocs(docs);
      docs = undefined;
    }
    document.head.querySelectorAll('link, meta').forEach(element => element.remove());
  });

  it('give a module to every page, and refuse a folder holding none', () => {
    expect(routes.length).toBe(3);
    expect(() => pageLoader('missing')).toThrow('No page in src/pages/missing');
  });

  it('give the parameters of every pattern with parameters to the prerendering, every symbol in every language', async () => {
    const patterns = [...new Set(patternsOf(routes).filter(pattern => pattern.includes('/:') && !pattern.endsWith('**')))];
    expect(Object.keys(prerenderParams).sort()).toEqual(patterns.sort());
    const symbols = API.reduce((count, apiPackage) => count + apiPackage.symbols.length, 0);
    const params = await Promise.all(Object.values(prerenderParams).map(params => params()));
    expect(params.flat().length).toBe(LANGS.length * (PAGES.length + 1 + symbols));
  });

  it('load the texts the first page reads before the router starts, which takes its routes from the server', async () => {
    expect(messagesOf('it')).toBeUndefined();
    await loadFirstPage('/it/reference/api/reactivity/signal');
    expect(messagesOf('it')).toBeDefined();
    expect(apiTextsOf('it', '@xaendar/reactivity')?.signal.summary).toBeTruthy();
  });

  it('load the module of the page of a path for a browser without the Navigation API, which defines its element', async () => {
    const cases = [
      ['/', 'page-home'],
      ['/it/signals/computed', 'page-signals-computed'],
      ['/en/reference/api/reactivity/signal', 'page-reference-api-symbol'],
      ['/en/reference/api/core/Missing', 'page-not-found'],
      ['/fr/signals', 'page-not-found']
    ];
    for (const [path, tag] of cases) {
      await loadPageOf(path);
      expect(customElements.get(tag), path).toBeDefined();
    }
  });

  it('give each page its title and head in its language', async () => {
    docs = await startDocs('/it/signals/computed');
    const page = `${SITE_ORIGIN}/it/signals/computed`;
    expect(head()).toEqual({
      lang: 'it',
      title: `${docs.i18n.translations().nav.pages['signals/computed']} — Xaendar`,
      links: [`canonical ${page}`, `alternate en ${SITE_ORIGIN}/en/signals/computed`, `alternate it ${page}`, `alternate x-default ${SITE_ORIGIN}/en/signals/computed`],
      meta: {
        'og:locale': 'it_IT',
        'og:title': document.title,
        'og:url': page,
        robots: 'index, follow, max-snippet:-1, max-image-preview:large',
        description: expect.stringContaining('Xaendar is a front-end library'),
        'og:description': expect.stringContaining('Build declarative Web Components')
      }
    });

    // The English home page at the root, whose canonical URL is /en
    expect(await docs.docsRouter.navigate('/')).toBe('done');
    expect(head().lang).toBe('en');
    expect(head().title).toBe('Xaendar — Declarative Web Components with Compile-Time Reactivity');
    expect(head().links[0]).toBe(`canonical ${SITE_ORIGIN}/en`);
  });

  it('describe the page of a symbol with its summary, as plain text', async () => {
    docs = await startDocs('/en/reference/api/reactivity/signal');
    const { title, meta } = head();
    expect(title).toBe('signal — Xaendar');
    expect(meta.description).not.toBe('');
    expect(meta.description).not.toMatch(/<|&[a-z]+;/);
    expect(meta['og:description']).toBe(meta.description);

    // The next page gives the description of the site again
    expect(await docs!.docsRouter.navigate('/en/signals/computed')).toBe('done');
    expect(head().meta.description).toContain('Xaendar is a front-end library');
  });

  it('show the page not found, not indexed, for a path of no page, in a language or out of one', async () => {
    docs = await startDocs('/it/missing');
    expect(docs.docsRouter.matches().at(-1)!.status).toBe(404);
    expect(head()).toEqual({
      lang: 'it',
      title: `${docs.i18n.translations().pages.notFound.title} — Xaendar`,
      links: [],
      meta: { 'og:locale': 'it_IT', 'og:title': document.title, robots: 'noindex' }
    });

    for (const path of ['/fr/signals', '/en/reference/api/core/Missing']) {
      expect(await docs.docsRouter.navigate(path)).toBe('done');
      expect(docs.docsRouter.matches().at(-1)!.status, path).toBe(404);
      expect(head().lang, path).toBe('en');
    }
  });
});

describe('the links of the site', () => {
  /**
   * The files holding links: the texts of the site and of the API reference, and the templates of the site (not the
   * snippets nor the examples it shows).
   */
  const files = [...ts.sys.readDirectory(`${SOURCES}/i18n`, ['.json']), ...['pages', 'shell', 'ui'].flatMap(folder => ts.sys.readDirectory(`${SOURCES}/${folder}`, ['.html']))];

  it('never point at a hash of the site', () => {
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(ts.sys.readFile(file), file).not.toMatch(/href=\\?"#\//);
    }
  });

  it('point from the texts at the pages of the site', () => {
    let count = 0;
    for (const file of files.filter(name => name.endsWith('.json'))) {
      for (const [link, , path = ''] of (ts.sys.readFile(file) ?? '').matchAll(/href=\\"\/(en|it)(?:\/([^"\\#?]*))?/g)) {
        count++;
        expect(PATHS.has(path), `${file}: ${link}`).toBe(true);
      }
    }
    expect(count).toBeGreaterThan(1000);
  });

  it('point from the templates at the pages of the site', () => {
    let count = 0;
    for (const file of files.filter(name => name.endsWith('.html'))) {
      for (const [link, path] of (ts.sys.readFile(file) ?? '').matchAll(/router\.(?:href|pathOf)\('([^']*)'/g)) {
        count++;
        expect(PATHS.has(path), `${file}: ${link}`).toBe(true);
      }
    }
    expect(count).toBeGreaterThan(50);
  });

  it('point from the packages on npm at the pages of the site', () => {
    const packages = `${SOURCES}/../../../packages`;
    const names = ts.sys.getDirectories(packages);
    expect(names.length).toBeGreaterThan(20);
    for (const name of names) {
      const { homepage } = JSON.parse(ts.sys.readFile(`${packages}/${name}/package.json`)!) as { homepage: string };
      expect(homepage.startsWith(`${SITE_ORIGIN}/en/`), name).toBe(true);
      expect(PATHS.has(homepage.slice(`${SITE_ORIGIN}/en/`.length)), `${name}: ${homepage}`).toBe(true);
    }
  });
});
