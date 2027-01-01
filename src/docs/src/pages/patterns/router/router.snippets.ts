import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `three-apis.ts`, shown by the page patterns/router.
 */
export const THREE_APIS: SourceFile = {
  name: 'three-apis.ts',
  lang: 'ts',
  code: `// 1. The fragment: changing it never loads a document, and the server never sees it
location.hash = '#/users/42';
addEventListener('hashchange', () => render(location.hash.slice(1)));

// 2. The History API: a real path, but each part by hand
history.pushState({ from: 'list' }, '', '/users/42');          // changes the URL, fires nothing
addEventListener('popstate', () => render(location.pathname)); // back and forward only
document.addEventListener('click', event => {
  // every link of the page: modifier keys, target, download, other origins... left to you
});

// 3. The Navigation API: one event for every navigation of the document
navigation.addEventListener('navigate', event => {
  if (!event.canIntercept || event.downloadRequest !== null) {
    return;                                                    // left to the browser
  }
  // links, back and forward, navigation.navigate(): the URL commits, scroll and focus follow the handler
  event.intercept({ handler: () => render(new URL(event.destination.url).pathname) });
});
navigation.navigate('/users/42', { state: { from: 'list' } });  // the state of the new history entry`
};

/**
 * The snippet `language-prefix.ts`, shown by the page patterns/router.
 */
export const LANGUAGE_PREFIX: SourceFile = {
  name: 'language-prefix.ts',
  lang: 'ts',
  code: `// app.routes.ts
import { defineRoutes, withHead, type GuardContext } from '@xaendar/router';

export const LANGS = ['en', 'it'] as const;
export type Lang = typeof LANGS[number];
export const isLang = (value: string | undefined): value is Lang => LANGS.includes(value as Lang);

// The language of a visitor on the URL without prefix: the request's on the server, the browser's else
function preferred({ request }: GuardContext): Lang {
  const asked = request?.headers.get('accept-language')?.split(',') ?? (import.meta.env.SSR ? [] : navigator.languages);
  return asked.map(tag => tag.trim().slice(0, 2).toLowerCase()).find(isLang) ?? 'en';
}

// Written once, shown under each language
const pages = defineRoutes([
  { path: '', component: HomePage },
  { path: 'about', component: AboutPage },
  { path: '**', component: NotFoundPage, status: 404 }
]);

export const routes = defineRoutes([
  { path: '', canActivate: [context => \`/\${preferred(context)}\`] },
  // canMatch: /de/about is no page of a language, so the last route takes it; the texts can be loaded here too
  { path: ':lang', canMatch: [({ params }) => isLang(params.lang)], children: pages },
  { path: '**', component: NotFoundPage, status: 404 }
]);

// The language of the document, its canonical URL and the same page in each language
export const head = withHead(({ params, path, origin, url }) => {
  if (!isLang(params.lang)) {
    return { lang: 'en', meta: [{ name: 'robots', content: 'noindex' }] };
  }

  const page = path.split('/').slice(2).join('/');
  return {
    lang: params.lang,
    links: [
      { rel: 'canonical', href: url },
      ...LANGS.map(lang => ({ rel: 'alternate', hreflang: lang, href: \`\${origin}/\${lang}\${page && \`/\${page}\`}\` }))
    ]
  };
}, { origin: 'https://example.com' });

// bootstrap.ts and entry-server.ts
await provideRoot(provideRouter(routes, withGuards(), head));

// entry-server.ts, for xd prerender: each pattern under :lang once per language
const langs = () => LANGS.map(lang => ({ lang }));
export const prerenderParams = { '/:lang': langs, '/:lang/about': langs };

// A template: a link in the language shown, and the page shown in another language
<a href="{router.href(\`/\${router.params().lang}/about\`)}">About</a>
<a href="{router.href(\`/it/\${router.path().split('/').slice(2).join('/')}\`)}" hreflang="it">Italiano</a>`
};

/**
 * The snippet `route-parameters.ts`, shown by the page patterns/router.
 */
export const ROUTE_PARAMETERS: SourceFile = {
  name: 'route-parameters.ts',
  lang: 'ts',
  code: `import { type CanMatch, defineRoutes } from '@xaendar/router';

const numericId: CanMatch<':id'> = ({ params }) => /^\\d+$/.test(params.id);

export const routes = defineRoutes([
  // optional: /users and /users/42 keep the same element
  { path: 'users', component: UsersPage, children: [{ path: ':id' }] },
  // checked: /orders/abc goes on to the routes after, the page not found here
  { path: 'orders/:id', component: OrderPage, canMatch: [numericId] },
  { path: '**', component: NotFoundPage }
]);
`
};

/**
 * The snippet `typed-routes.ts`, shown by the page patterns/router.
 */
export const TYPED_ROUTES: SourceFile = {
  name: 'typed-routes.ts',
  lang: 'ts',
  code: `// app.routes.ts
import { type CanActivate, type GuardResult, type Preload, Router, defineRoutes } from '@xaendar/router';

// the path of a route from the root, written once: in the table and in the types of its callbacks
const USER = 'users/:id';

const user: Preload<User, typeof USER> = ({ params, inject, signal }) => inject(Api).getUser(params.id, { signal });
const signedIn: CanActivate<typeof USER> = ({ inject }) => inject(Session).signedIn() || '/login';

export const routes = defineRoutes([
  { path: '', component: HomePage },
  { path: USER, component: UserPage, preload: { user }, canActivate: [signedIn] },
  // an inline guard calling the router annotates its return: the table would read its own type
  { path: 'admin', component: AdminPage, canActivate: [({ inject }): GuardResult => inject(Session).isAdmin() || (inject(Router).isActive('/admin') ? false : '/login')] },
  { path: '**', component: NotFoundPage, status: 404 }
]);

declare module '@xaendar/router' {
  interface Register {
    readonly routes: typeof routes;
  }
}

// anywhere in the application
router.navigate('/users/42?tab=posts');  // ok
router.navigate(\`/users/\${id}\`);          // ok: a computed segment fills a parameter
router.navigate('/user/42');             // error: No route matches "/user/42"
router.navigate(pathFromServer);         // a string is never checked: the router keeps it in the application
`
};

/**
 * The snippet `typed-link.xd.component.html`, shown by the page patterns/router.
 */
export const TYPED_LINK: SourceFile = {
  name: 'typed-link.xd.component.html',
  lang: 'html',
  code: `<a @@routerLink(to="/users/42")>Ada</a>                     <!-- checked as its literal -->
<a @@routerLink(to="{ \`/users/\${user.id}\` }")>{ user.name }</a>
<a @@routerLink(to="/user/42")>Ada</a>                      <!-- error: No route matches "/user/42". Did you mean "/users/:id"? -->
`
};
