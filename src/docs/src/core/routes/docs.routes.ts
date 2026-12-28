import { withAnnouncer, withErrorComponent, withGuards, withHead, type GuardContext, type HeadContext, type HeadMeta, type PageHead, type Route, type RouterFeature, type ViewRoute } from '@xaendar/router';
import { DocsLoadErrorComponent } from '../../shell/docs-load-error/docs-load-error.xd.component';
import { apiTextsOf, loadApiTexts } from '../i18n/api-texts';
import { isLang, langOf, LANGS, pagePathOf, type Lang } from '../i18n/lang.utils';
import { loadMessages, messagesOf } from '../i18n/messages';
import { API_REFERENCE_PATH, isApiSymbolPath, PAGES, pageTitle, type DocsPage } from './routes';

/**
 * The origin the site is deployed at: its canonical URLs.
 */
export const SITE_ORIGIN = 'https://xaendar.eu';

/**
 * The name of the site, after the title of each page.
 */
const SITE_NAME = 'Xaendar';

/**
 * The title of the home page, the one of `index.html`.
 */
const HOME_TITLE = 'Xaendar — Declarative Web Components with Compile-Time Reactivity';

/**
 * The description of the pages giving none of their own, the one of `index.html`: given again after a page giving its
 * own, whose metas the router would remove otherwise.
 */
const SITE_DESCRIPTION = 'Xaendar is a front-end library for building declarative Web Components with fine-grained, compile-time reactivity. Read the official documentation and guides.';

/**
 * The Open Graph description of the pages giving none of their own, the one of `index.html`.
 */
const SITE_OG_DESCRIPTION = 'Build declarative Web Components with fine-grained, compile-time reactivity. Explore the official Xaendar documentation.';

/**
 * The locale of each language, for the metas of Open Graph.
 */
const LOCALES: Readonly<Record<Lang, string>> = { en: 'en_US', it: 'it_IT' };

/**
 * The patterns of the pages of the symbols of the API reference, below a language: `<package>/<Name>`, and
 * `<package>/<entry point>/<Name>` for the entry points of a package (`core/testing`).
 */
const SYMBOL_PATTERNS = [`${API_REFERENCE_PATH}/:package/:symbol`, `${API_REFERENCE_PATH}/:package/:entry/:symbol`];

/**
 * The module of every page, loaded on demand: a page brings along the components and directives its template imports,
 * and nothing else. The switch button is left out: the top bar imports it.
 */
const PAGE_MODULES = import.meta.glob<Record<string, unknown>>(['../../pages/**/*.xd.component.ts', '!../../pages/components/switch-button/**']);

/**
 * The data of the API reference, loaded by the guard of the pages of the symbols, which the head then reads.
 */
let apiData: typeof import('../../pages/reference/api/api.data') | undefined;

/**
 * Gives the loader of the class of a page, from its folder below `src/pages`: the only class its module exports.
 *
 * @param folder - The folder of the page, as `signals/computed`.
 * @returns The loader of the class.
 * @throws When no module is in the folder, as the table is created.
 */
export function pageLoader(folder: string): () => Promise<CustomElementConstructor> {
  const load = PAGE_MODULES[`../../pages/${folder}/${folder.slice(folder.lastIndexOf('/') + 1)}.xd.component.ts`];
  if (!load) {
    throw new Error(`No page in src/pages/${folder}`);
  }

  return () => load().then(module => Object.values(module).find(value => typeof value === 'function') as CustomElementConstructor);
}

/**
 * Loads the texts of a language for a guard.
 *
 * @param lang - The language.
 * @returns `true` at once when they are loaded, else a promise resolving to `true` once they are (rejected with the
 *   error of the loading, which shows the error page).
 */
function canMatchTexts(lang: Lang): boolean | Promise<boolean> {
  return messagesOf(lang) ? true : loadMessages(lang).then(() => true);
}

/**
 * The guard of the routes of a language: the first segment is one, and its texts are loaded.
 *
 * @param context - The context of the navigation.
 * @returns `false` for a segment that is no language, else what {@link canMatchTexts} answers.
 */
function canMatchLang({ params }: GuardContext): boolean | Promise<boolean> {
  return isLang(params.lang) && canMatchTexts(params.lang);
}

/**
 * The guard of the routes in English out of a language (the home page at the root, the page not found of the paths of
 * no language): the English texts are loaded.
 *
 * @returns What {@link canMatchTexts} answers.
 */
function canMatchEnglish(): boolean | Promise<boolean> {
  return canMatchTexts('en');
}

/**
 * Loads the data of the API reference, then the texts of the symbol a path names, in a language.
 *
 * @param lang - The language.
 * @param path - The path of the page, from the root.
 * @returns A promise resolving to `true` once the texts are loaded, `false` for a path naming no symbol.
 */
async function loadSymbol(lang: Lang, path: string): Promise<boolean> {
  apiData = await import('../../pages/reference/api/api.data');
  const entry = apiData.findApiSymbol(pagePathOf(path));
  if (!entry) {
    return false;
  }

  await loadApiTexts(lang, entry.apiPackage.name);
  return true;
}

/**
 * The guard of the pages of the symbols: the path names a symbol of the API reference, whose texts are loaded in the
 * language of the route before the page shows, on the server too.
 *
 * @param context - The context of the navigation.
 * @returns A promise resolving to `true` once the texts are loaded, `false` for a path naming no symbol (not found).
 */
function canMatchSymbol({ params, path }: GuardContext): Promise<boolean> {
  return loadSymbol(langOf(params), path);
}

/**
 * Loads what the first page of the browser reads, before the router starts: the router takes the routes the server
 * decided for that page from the page itself, without running their guards, which load the texts of the others.
 *
 * @param path - The path of the page, from the root.
 * @returns A promise resolving once the texts of its language, and the ones of its symbol if any, are loaded.
 */
export async function loadFirstPage(path: string): Promise<void> {
  const [first] = path.split('/').filter(Boolean);
  const lang = isLang(first) ? first : 'en';
  await loadMessages(lang);
  if (isApiSymbolPath(pagePathOf(path))) {
    await loadSymbol(lang, path);
  }
}

/**
 * Loads the module of the page of a path, as the router would: defined, the element the server rendered for it
 * hydrates where it is. For a browser without the Navigation API, where the router cannot run and the outlet keeps the
 * page of the server.
 *
 * @param path - The path of the page, from the root.
 * @returns A promise resolving once the module is loaded: the home page, a page of the navigation, the page of the
 *   symbols, else the page not found.
 */
export async function loadPageOf(path: string): Promise<void> {
  const [first] = path.split('/').filter(Boolean);
  const page = pagePathOf(path);
  let folder = 'not-found';
  if (first === undefined || (isLang(first) && page === '')) {
    folder = 'home';
  } else if (isLang(first) && PAGES.some(other => other.path === page)) {
    folder = page;
  } else if (isLang(first) && isApiSymbolPath(page)) {
    apiData = await import('../../pages/reference/api/api.data');
    folder = apiData.findApiSymbol(page) ? 'reference/api-symbol' : folder;
  }

  await pageLoader(folder)();
}

/**
 * Makes the title of a page: its title in the language of the route, followed by the name of the site.
 *
 * @param page - The page.
 * @returns The title function of its route, the name of the site alone while the texts of the language are not loaded.
 */
function titleOf(page: DocsPage): ViewRoute['title'] {
  return ({ params }) => {
    const messages = messagesOf(langOf(params));
    return messages ? `${pageTitle(page, messages)} — ${SITE_NAME}` : SITE_NAME;
  };
}

/**
 * The title of the page not found, in the language of the route.
 *
 * @param context - The parameters of the route.
 * @returns The title, the name of the site alone while the texts of the language are not loaded.
 */
function notFoundTitle({ params }: { readonly params: Readonly<Record<string, string>> }): string {
  const messages = messagesOf(langOf(params));
  return messages ? `${messages.pages.notFound.title} — ${SITE_NAME}` : SITE_NAME;
}

/**
 * The routes of the pages of a language, below `/:lang`: the home page, every page of the navigation, the pages of the
 * symbols and the page not found.
 */
const LANG_ROUTES: readonly Route[] = [
  { path: '', load: pageLoader('home'), title: HOME_TITLE },
  ...PAGES.map((page): Route => ({ path: page.path, load: pageLoader(page.path), title: titleOf(page) })),
  ...SYMBOL_PATTERNS.map((path): Route => ({
    path,
    canMatch: [canMatchSymbol],
    load: pageLoader('reference/api-symbol'),
    title: ({ params }) => `${params.symbol} — ${SITE_NAME}`
  })),
  { path: '**', load: pageLoader('not-found'), status: 404, title: notFoundTitle }
];

/**
 * The routes of the site: the English home page at the root (its canonical URL being `/en`), the pages of each
 * language below it, and the page not found, in English, for the paths of no language.
 */
export const routes: readonly Route[] = [
  { path: '', canMatch: [canMatchEnglish], load: pageLoader('home'), title: HOME_TITLE },
  { path: ':lang', canMatch: [canMatchLang], children: LANG_ROUTES },
  { path: '**', canMatch: [canMatchEnglish], load: pageLoader('not-found'), status: 404, title: notFoundTitle }
];

/**
 * The URL of a page in a language, on the origin of the site.
 *
 * @param lang - The language.
 * @param page - The path of the page, `''` for the home page.
 * @returns The absolute URL.
 */
function siteUrl(lang: Lang, page: string): string {
  return `${SITE_ORIGIN}/${lang}${page ? `/${page}` : ''}`;
}

/**
 * Removes the markup of a text of the documentation, for a meta.
 *
 * @param html - The text, written in HTML by the documentation itself.
 * @returns Its text, the entities the texts use decoded.
 */
function plainText(html: string): string {
  return html.replace(/<[^>]*>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');
}

/**
 * Reads the summary of a symbol in a language, once its guard loaded its texts.
 *
 * @param lang - The language.
 * @param page - The path of the page of the symbol.
 * @returns The summary as plain text, `undefined` for a page of no symbol.
 */
function apiSymbolSummary(lang: Lang, page: string): string | undefined {
  const entry = apiData?.findApiSymbol(page);
  const summary = entry && apiTextsOf(lang, entry.apiPackage.name)?.[entry.symbol.name]?.summary;
  return summary && plainText(summary);
}

/**
 * Gives the head of each page: its language, its canonical URL, the same page in the other languages, and the metas
 * of Open Graph; the description of a symbol of the API reference. A page not found has no canonical URL and is not
 * indexed.
 *
 * @param context - The context of the page.
 * @returns Its head.
 */
export function docsHead({ path, params, matches, title }: HeadContext): PageHead {
  const lang = langOf(params);
  const page = pagePathOf(path);
  const meta: HeadMeta[] = [
    { property: 'og:locale', content: LOCALES[lang] },
    { property: 'og:title', content: title ?? SITE_NAME }
  ];
  if (!matches.length || matches.at(-1)!.status === 404) {
    meta.push({ name: 'robots', content: 'noindex' });
    return { lang, links: [], meta };
  }

  meta.push({ property: 'og:url', content: siteUrl(lang, page) }, { name: 'robots', content: 'index, follow, max-snippet:-1, max-image-preview:large' });
  const summary = apiSymbolSummary(lang, page);
  meta.push({ name: 'description', content: summary || SITE_DESCRIPTION }, { property: 'og:description', content: summary || SITE_OG_DESCRIPTION });

  return {
    lang,
    links: [
      { rel: 'canonical', href: siteUrl(lang, page) },
      ...LANGS.map(other => ({ rel: 'alternate', hreflang: other, href: siteUrl(other, page) })),
      { rel: 'alternate', hreflang: 'x-default', href: siteUrl('en', page) }
    ],
    meta
  };
}

/**
 * The features of the router of the site: the guards and the preloads of its routes, the announcement of each page,
 * its error page, shown when a page or its texts cannot be loaded, and the head of each page.
 */
export const routerFeatures: readonly RouterFeature[] = [withGuards(), withAnnouncer(), withErrorComponent(DocsLoadErrorComponent), withHead(docsHead)];

/**
 * The parameters of the pages of every symbol, in every language.
 *
 * @returns The language, the package, its entry point if any, and the name of each symbol.
 */
async function symbolParams(): Promise<{ lang: string, package: string, entry?: string, symbol: string }[]> {
  const { API } = await import('../../pages/reference/api/api.data');
  return LANGS.flatMap(lang => API.flatMap(({ name, symbols }) => {
    const [pkg, entry] = name.slice(name.indexOf('/') + 1).split('/');
    return symbols.map(({ name: symbol }) => ({ lang, package: pkg, ...entry === undefined ? {} : { entry }, symbol }));
  }));
}

/**
 * The parameters of each pattern of the table, for `xd prerender`: every language, and every symbol of the API
 * reference in each.
 */
export const prerenderParams = {
  '/:lang': () => LANGS.map(lang => ({ lang })),
  ...Object.fromEntries(PAGES.map(page => [`/:lang/${page.path}`, () => LANGS.map(lang => ({ lang }))])),
  [`/:lang/${SYMBOL_PATTERNS[0]}`]: async () => (await symbolParams()).filter(params => params.entry === undefined),
  [`/:lang/${SYMBOL_PATTERNS[1]}`]: async () => (await symbolParams()).filter(params => params.entry !== undefined)
};
