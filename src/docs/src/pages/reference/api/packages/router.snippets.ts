import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet `app.routes.ts`, shown by the API reference of router.
 */
export const ROUTES_TABLE: SourceFile = {
  name: 'app.routes.ts',
  lang: 'ts',
  code: `import { defineRoutes } from '@xaendar/router';
import { AdminLayoutComponent } from './admin/admin-layout.xd.component';
import { HomePageComponent } from './home-page.xd.component';
import { NotFoundPageComponent } from './not-found-page.xd.component';

/**
 * Tried in order: the first route whose segments match the path wins.
 */
export const routes = defineRoutes([
  { path: '', component: HomePageComponent },
  // Loaded the first time a navigation matches it: the previous page stays until the module is there
  { path: 'users/:id', load: () => import('./users/user-page.xd.component').then(module => module.UserPageComponent) },
  {
    path: 'admin',
    component: AdminLayoutComponent,   // shows the nested routes in its own <xd-router-outlet>
    children: [
      { path: '', load: () => import('./admin/dashboard.xd.component').then(module => module.DashboardComponent) },
      { path: 'logs/:level', load: () => import('./admin/logs.xd.component').then(module => module.LogsComponent) }
    ]
  },
  // Every segment left: the not-found page, last of its list
  { path: '**', component: NotFoundPageComponent }
]);`
};

/**
 * The snippet `main.ts`, shown by the API reference of router.
 */
export const MAIN: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import { provideRoot } from '@xaendar/di';
import { defineRouterOutlet, provideRouter, withAnnouncer } from '@xaendar/router';
import { loadSignals } from '@xaendar/signals';
import { routes } from './app/app.routes';

loadSignals();
// The root starts the router: the promise waits for the routes of the current URL, lazy ones loaded.
// withAnnouncer() tells the screen readers each page shown
await provideRoot([...provideRouter(routes, withAnnouncer())]);
// Before an outlet connects
defineRouterOutlet();

await import('./app/app.xd.component');`
};

/**
 * The snippet `user-page.xd.component.ts`, shown by the API reference of router.
 */
export const QUERY_PARAM: SourceFile = {
  name: 'product-list.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { queryParam, Router, type QueryParam } from '@xaendar/router';

@WebComponent({
  selector: 'ex-product-list',
  templateUrl: './product-list.xd.component.html'
})
export class ProductListComponent extends CustomElement {
  @Inject(Router)
  public accessor router!: Router;

  /**
   * ?q=…: read as '' without it, written over the current history entry (one step back for the whole typing).
   * Created at the first read, since the router is injected then: never in a field initializer.
   */
  public get search(): QueryParam<string> {
    return this._search ??= queryParam(this.router, 'q', { default: '' });
  }

  /**
   * ?page=…: a number, 1 without it and never written when 1; each page a history entry.
   */
  public get page(): QueryParam<number> {
    return this._page ??= queryParam(this.router, 'page', { parse: Number, default: 1, history: 'push' });
  }

  private _search?: QueryParam<string>;
  private _page?: QueryParam<number>;

  /**
   * A new search starts from the first page: both written in one navigation.
   */
  public onSearch(value: string): void {
    this.search.set(value);
    this.page.set(1);
  }

  public nextPage(): void {
    this.page.update(page => page + 1);
  }
}
// template: <input #field value="{search()}" (input)="onSearch(field.value)" />
//           <button (click)="nextPage()">Page {page() + 1}</button>
`
};

export const USER_PAGE: SourceFile = {
  name: 'user-page.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { Router } from '@xaendar/router';

/**
 * The state of the history entry, given by router.navigate('/users/42', { data: { from: 'search' } }).
 */
type UserPageData = { readonly from: string } | undefined;

@WebComponent({
  selector: 'ex-user-page',
  templateUrl: './user-page.xd.component.html'
})
export class UserPageComponent extends CustomElement {
  /**
   * The router of the document, injected at the first read: never in a field initializer.
   */
  @Inject(Router)
  public accessor router!: Router;

  /**
   * Where the navigation came from: undefined after a link, an URL typed or a bookmark.
   */
  public from(): string | undefined {
    return (this.router.data() as UserPageData)?.from;
  }
}`
};

/**
 * The snippet `app.xd.component.ts`, shown by the API reference of router.
 */
export const APP_SHELL: SourceFile = {
  name: 'app.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { Router } from '@xaendar/router';

@WebComponent({
  selector: 'ex-app',
  styleUrl: './app.xd.component.css',
  templateUrl: './app.xd.component.html'
})
export class AppComponent extends CustomElement {
  /**
   * Read by the template: href() for the base, isActive() for the active link.
   */
  @Inject(Router)
  public accessor router!: Router;
}`
};

/**
 * The snippet `admin-layout.xd.component.ts`, shown by the API reference of router.
 */
export const ADMIN_LAYOUT: SourceFile = {
  name: 'admin-layout.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { Router } from '@xaendar/router';

/**
 * The element of the route admin: kept while the path stays below /admin, its outlet changing the nested page.
 */
@WebComponent({
  selector: 'ex-admin-layout',
  templateUrl: './admin-layout.xd.component.html'
})
export class AdminLayoutComponent extends CustomElement {
  @Inject(Router)
  public accessor router!: Router;
}`
};

/**
 * The snippet `product-filters.xd.component.ts`, shown by the API reference of router.
 */
export const NAVIGATE: SourceFile = {
  name: 'product-filters.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { Router, type NavigationOutcome } from '@xaendar/router';

@WebComponent({
  selector: 'ex-product-filters',
  templateUrl: './product-filters.xd.component.html'
})
export class ProductFiltersComponent extends CustomElement {
  @Inject(Router)
  public accessor router!: Router;

  /**
   * /products?category=books&page=3 → /products?category=books&sort=price: the other parameters kept, null removing
   * page. The page stays the same element, only the bindings reading the query run again.
   */
  public sortByPrice(): void {
    void this.router.navigate('?sort=price', { queryHandling: 'merge', query: { page: null } });
  }

  /**
   * Hidden data: in the state of the history entry, not in the URL, given again by back, forward and reloads.
   * Structured-cloneable only: no function, no instance of a class of its own.
   */
  public open(id: string): Promise<NavigationOutcome> {
    // 'done' once shown, 'cancelled' when another navigation started meanwhile
    return this.router.navigate(\`/products/\${id}\`, { data: { from: 'filters' } });
  }

  /**
   * The current URL is refused ('same-url') unless forced: force creates the elements of the routes again,
   * in the same document, which location.reload() would load.
   */
  public recreate(): void {
    void this.router.navigate(this.router.url(), { force: true, replace: true });
  }
}`
};

/**
 * The snippet `query-handling.ts`, shown by the API reference of router.
 */
export const QUERY_HANDLING: SourceFile = {
  name: 'query-handling.ts',
  lang: 'ts',
  code: `// Current URL: /products?category=books&page=3, base /
router.href('?page=4');                                       // '/products?page=4' (replace, the default)
router.href('?page=4', { queryHandling: 'merge' });           // '/products?category=books&page=4'
router.href('/products', { queryHandling: 'merge', query: { category: null } }); // '/products?page=3'
router.href('/products/42', { queryHandling: 'preserve' });   // '/products/42?category=books&page=3'
router.href('/search', { query: { tags: ['a', 'b'], all: true } }); // '/search?tags=a&tags=b&all=true'
router.href('#reviews');                                      // '/products?category=books&page=3#reviews'`
};

/**
 * The snippet `menu.service.ts`, shown by the API reference of router.
 */
export const ROUTES_TOKEN: SourceFile = {
  name: 'menu.service.ts',
  lang: 'ts',
  code: `import { inject, ProvideIn } from '@xaendar/di';
import { ROUTES } from '@xaendar/router';

@ProvideIn('root')
export class MenuService {
  /**
   * The paths of the first level, the parameters and the not-found route left out: the table provideRouter was given.
   */
  public readonly paths = inject(ROUTES)
    .map(route => route.path)
    .filter(path => path !== '**' && !path.includes(':'));
}`
};

/**
 * The snippet `home-link.ts`, shown by the API reference of router.
 */
export const PLAIN_ELEMENT: SourceFile = {
  name: 'home-link.ts',
  lang: 'ts',
  code: `import { inject } from '@xaendar/di';
import { Router } from '@xaendar/router';

/**
 * A custom element written without Xaendar: the router only needs @xaendar/di and the global Signal.
 */
class HomeLink extends HTMLElement {
  public connectedCallback(): void {
    // Looked up from the element, once connected
    const router = inject(this, Router);
    const link = document.createElement('a');
    link.href = router.href('/');      // a plain link: the Navigation API intercepts its click
    link.textContent = 'Home';
    this.replaceChildren(link);
  }
}

customElements.define('ex-home-link', HomeLink);`
};

/**
 * The snippet `auth.guard.ts`, shown by the API reference of router.
 */
export const EXTERNAL_REDIRECT: SourceFile = {
  name: 'session.guard.ts',
  lang: 'ts',
  code: `import { readCookie } from '@xaendar/common';
import type { CanActivate } from '@xaendar/router';

/**
 * Lets in the requests carrying a session, else sends the document to the identity provider.
 * The browser calls it again for the first page: its code never reads an HttpOnly cookie, for which it asks the API
 * instead, or the provider and this guard would send the document to each other forever.
 * In the routes: { path: 'account', component: AccountPageComponent, canActivate: [hasSession], headers: { 'Cache-Control': 'private, no-store' } }
 */
export const hasSession: CanActivate = ({ request, url }) => {
  // On the server, the request being rendered: its cookies and headers. undefined in the browser, which reads its own
  // cookies, and on a server whose entry gives no request
  if (readCookie('session', request) !== undefined) {
    return true;
  }
  // Out of the application: only a command a guard writes, never a string, which stays a path of the application
  return { url: \`https://id.example.com/login?return=\${encodeURIComponent(url)}\` };
};
`
};

export const BREADCRUMB: SourceFile = {
  name: 'breadcrumb.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { matchedRoutes, Router, type MatchedRoute } from '@xaendar/router';

/**
 * Template:
 * <nav aria-label="Breadcrumb">
 *   @for (crumb of crumbs; track crumb.path) {
 *     <a @@routerLink(to="{crumb.path}" exact="{true}")>{crumb.title}</a>
 *   }
 * </nav>
 */
@WebComponent({
  selector: 'app-breadcrumb',
  templateUrl: './breadcrumb.xd.component.html'
})
export class BreadcrumbComponent extends CustomElement {
  @Inject(Router)
  public accessor router!: Router;

  /** One entry per route of the page declaring a title: { path: 'users/:id', title: ({ preloaded }) => preloaded.user.name } */
  public get crumbs(): readonly MatchedRoute[] {
    return matchedRoutes(this.router).filter(level => level.title !== undefined);
  }
}`
};

export const PREFETCH: SourceFile = {
  name: 'cart.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { signal } from '@xaendar/reactivity';
import { prefetch, Router } from '@xaendar/router';

@WebComponent({
  selector: 'app-cart',
  templateUrl: './cart.xd.component.html'
})
export class CartComponent extends CustomElement {
  @Inject(Router)
  public accessor router!: Router;
  /** The names of the products in the cart. */
  public readonly items = signal<string[]>([]);

  /** The code of the checkout as soon as the cart holds something. */
  public onInit(): void {
    this.effect(() => {
      if (this.items().length) {
        prefetch(this.router, '/checkout');
      }
    });
  }

  /** (pointerenter) of the button: its values too, which the navigation takes instead of preloading again. */
  public warm(): void {
    prefetch(this.router, '/checkout', { preloads: true });
  }
}`
};

export const PAGE_RESPONSE: SourceFile = {
  name: 'session.guard.ts',
  lang: 'ts',
  code: `import { HttpClient, pathSegment } from '@xaendar/http';
import { notFound, type CanActivate, type Preload } from '@xaendar/router';

/**
 * Renews the cookie of the session with each page rendered for a signed-in user.
 * context.request and context.response are undefined in the browser, which calls the guard again for that page and never
 * reads an HttpOnly cookie: there the API tells whether the session is good.
 */
export const renewSession: CanActivate = async ({ inject, request, response, signal }) => {
  if (!request) {
    const answer = await inject(HttpClient).fetch('/api/session', signal);
    return answer.ok || '/login';
  }

  // As it came, never decoded: it is sent back the same
  const session = /(?:^|; )session=([^;]+)/.exec(request.headers.get('cookie') ?? '')?.[1];
  if (!session) {
    // The headers are sent with a redirect too
    response?.headers.append('Set-Cookie', 'returning=1; Path=/');
    return '/login';
  }

  response?.headers.append('Set-Cookie', \`session=\${session}; Path=/; HttpOnly; Secure; Max-Age=3600\`);
  response?.headers.set('Vary', 'Cookie');
  return true;
};

/** A product withdrawn answers 410 with the error page of its route, instead of the 404 of notFound(). */
export const product: Preload<Product, 'products/:id'> = async ({ inject, params, response, signal }) => {
  const answer = await inject(HttpClient).fetch(\`/api/products/\${pathSegment(params.id)}\`, signal);
  if (answer.status === 410) {
    if (response) {
      response.status = 410;
    }
    throw notFound();
  }
  return answer.json();
};`
};

export const AUTH_GUARD: SourceFile = {
  name: 'auth.guard.ts',
  lang: 'ts',
  code: `import { HttpClient } from '@xaendar/http';
import type { CanActivate } from '@xaendar/router';
import { AuthService } from './auth.service';

/**
 * Lets a signed-in user in, else sends them to /login, which brings them back to the URL guarded once signed in.
 * In the routes: { path: 'account', component: AccountPageComponent, canActivate: [signedIn] }
 */
export const signedIn: CanActivate = async ({ inject, url, signal }) => {
  // HttpClient, not fetch(): on the server it knows the origin of the site and sends the cookies of the visitor.
  // signal aborts when another navigation supersedes this one: the router then ignores the answer
  const response = await inject(HttpClient).fetch('/api/session', signal);
  if (response.ok) {
    // context.inject, after an await too: the providers of the root (provideRoot), never the ones of an element.
    // Never inject() of @xaendar/di in a guard: it works only while a provider creates a value
    inject(AuthService).signIn(await response.json());
    return true;
  }
  // A redirect with options: a target as router.navigate takes it, its query, its data, replace
  return { path: '/login', options: { query: { returnUrl: url } } };
};

/**
 * A synchronous guard; a string redirects too: a path from the root, or '?…' / '#…' of the URL guarded.
 * After signedIn, which fills the service: canActivate: [signedIn, admin], or on a route below the one of signedIn.
 */
export const admin: CanActivate = ({ inject }) => inject(AuthService).isAdmin() || '/forbidden';`
};

/**
 * The snippet `unsaved-changes.guard.ts`, shown by the API reference of router.
 */
export const UNSAVED_CHANGES: SourceFile = {
  name: 'unsaved-changes.guard.ts',
  lang: 'ts',
  code: `import type { CanDeactivate } from '@xaendar/router';
import { DialogService } from '../dialog.service';
import type { EditorPageComponent } from './editor-page.xd.component';

/**
 * Asks before leaving an editor with unsaved changes: typed for its page, accepted in the routes all the same.
 * In the routes: { path: 'posts/:id/edit', component: EditorPageComponent, canDeactivate: [unsavedChanges] }
 */
export const unsavedChanges: CanDeactivate<EditorPageComponent> = async (editor, { inject }) => {
  // The element the outlet shows for the route: undefined before it shows it
  if (!editor?.dirty()) {
    return true;
  }
  // While the dialog is open, the URL and the history stay as they are (a back button shows its URL meanwhile):
  // confirmed, the navigation goes on, refused, nothing happened
  return inject(DialogService).confirm('Leave without saving your changes?');
};`
};

/**
 * The snippet of an editor page warning before the document unloads, shown by the guide of the router.
 */
export const UNSAVED_CHANGES_PAGE: SourceFile = {
  name: 'editor-page.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

@WebComponent({
  selector: 'ex-editor-page',
  templateUrl: './editor-page.xd.component.html'
})
export class EditorPageComponent extends CustomElement {
  /**
   * Whether the editor holds changes not saved yet: read by the canDeactivate guard too.
   */
  public readonly dirty = signal(false);

  /**
   * Asks the browser for its own confirmation: its text cannot be chosen, and nothing else can be shown or awaited here.
   */
  private readonly _warn = (event: BeforeUnloadEvent): void => event.preventDefault();

  /**
   * Closing the tab, a reload, an URL typed or a link out of the application unload the document: no navigation of
   * the router, so no guard. Listening only while there are changes keeps the page in the back/forward cache.
   */
  public onInit(): void {
    this.effect(() => {
      if (this.dirty()) {
        addEventListener('beforeunload', this._warn);
      } else {
        removeEventListener('beforeunload', this._warn);
      }
    });
  }

  /**
   * Left through the router, the guard answered: the document no longer warns.
   */
  public onDestroy(): void {
    removeEventListener('beforeunload', this._warn);
  }
}`
};

/**
 * The snippet `app.routes.ts` with `canMatch`, shown by the API reference of router.
 */
export const DASHBOARDS: SourceFile = {
  name: 'app.routes.ts',
  lang: 'ts',
  code: `import { defineRoutes, type CanMatch } from '@xaendar/router';
import { AuthService } from './auth.service';
import { FeatureFlags } from './feature-flags.service';
import { NotFoundPageComponent } from './not-found-page.xd.component';

const isAdmin: CanMatch = ({ inject }) => inject(AuthService).isAdmin();
const searchEnabled: CanMatch = ({ inject }) => inject(FeatureFlags).enabled('search');

export const routes = defineRoutes([
  // Two pages on the same path: false makes the router try the next route, as if the path did not match
  { path: 'dashboard', canMatch: [isAdmin], load: () => import('./admin/admin-dashboard.xd.component').then(module => module.AdminDashboardComponent) },
  { path: 'dashboard', load: () => import('./user-dashboard.xd.component').then(module => module.UserDashboardComponent) },
  // A feature flag: off, /search falls through to the not-found route, and its module is never downloaded
  { path: 'search', canMatch: [searchEnabled], load: () => import('./search-page.xd.component').then(module => module.SearchPageComponent) },
  { path: '**', component: NotFoundPageComponent }
]);`
};

/**
 * The snippet `app.routes.ts` with `redirectTo`, shown by the API reference of router.
 */
export const REDIRECTS: SourceFile = {
  name: 'app.routes.ts',
  lang: 'ts',
  code: `import { defineRoutes } from '@xaendar/router';
import { HomePageComponent } from './home-page.xd.component';
import { SearchPageComponent } from './search-page.xd.component';
import { UserPageComponent } from './users/user-page.xd.component';

export const routes = defineRoutes([
  // A redirect route matches the whole path only: '' is / alone
  { path: '', redirectTo: '/home' },
  // From the root of the application, ':id' filled from the match: /people/42?tab=posts#bio → /users/42?tab=posts#bio,
  // the data of the navigation kept
  { path: 'people/:id', redirectTo: '/users/:id' },
  // A target with its own query: the query of the navigation is dropped
  { path: 'find', redirectTo: '/search?sort=recent' },
  { path: 'home', component: HomePageComponent },
  { path: 'users/:id', component: UserPageComponent },
  { path: 'search', component: SearchPageComponent }
]);`
};

/**
 * The snippet `checkout-button.xd.component.ts`, shown by the API reference of router.
 */
export const OUTCOMES: SourceFile = {
  name: 'checkout-button.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { Router } from '@xaendar/router';

@WebComponent({
  selector: 'ex-checkout-button',
  templateUrl: './checkout-button.xd.component.html'
})
export class CheckoutButtonComponent extends CustomElement {
  @Inject(Router)
  public accessor router!: Router;

  public async checkout(): Promise<void> {
    // Rejected with what a guard throws, or with the error of the loading of a route
    const outcome = await this.router.navigate('/checkout');
    switch (outcome) {
      case 'done':         // /checkout is shown
        break;
      case 'redirected':   // a guard or a redirectTo sent it elsewhere, shown: router.url() tells where
        break;
      case 'blocked':      // a guard answered false: the URL and the history never changed
        break;
      case 'same-url':     // already on /checkout, without force
        break;
      case 'cancelled':    // another navigation started meanwhile
        break;
    }
  }
}`
};

/**
 * The snippet `user.routes.ts`, shown by the API reference of router.
 */
export const PRELOAD: SourceFile = {
  name: 'user.routes.ts',
  lang: 'ts',
  code: `import { defineRoutes, type Preload } from '@xaendar/router';
import { UserApi, type User } from './users/user.api';

/**
 * Loads the user of the route before the page shows: the navigation waits, the previous page staying meanwhile.
 * Handled here, a failure shows the page with null instead of refusing the navigation.
 */
const user: Preload<User | null, 'users/:id'> = ({ params, inject, signal }) => inject(UserApi).get(params.id, { signal }).catch(() => null);

export const routes = defineRoutes([
  {
    path: 'users/:id',
    load: () => import('./users/user-page.xd.component').then(module => module.UserPageComponent),
    // Run again when :id changes, with force and refresh(); never for a change of the query alone
    preload: { user, roles: ({ inject }) => inject(UserApi).roles() }
  }
]);

// In the page: this.router.preloaded().user`
};

/**
 * The snippet `main.ts` of a router keeping the values preloaded for back and forward, shown by the API reference of
 * router and the router pattern.
 */
export const PRELOAD_KEEP: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import { provideRoot } from '@xaendar/di';
import { defineRouterOutlet, provideRouter, withPreloadCache, withPreloads } from '@xaendar/router';
import { loadSignals } from '@xaendar/signals';
import { doc, user } from './app/app.preloads';

loadSignals();
await provideRoot(provideRouter(
  [
    // Back or forward to an entry within five minutes of its load: the same user, no request
    { path: 'users/:id', load: () => import('./app/user-page.xd.component').then(module => module.UserPageComponent), preload: { user }, preloadKeep: 5 * 60_000 },
    // Reused while the entry stays in the history
    { path: 'docs/:page', load: () => import('./app/doc-page.xd.component').then(module => module.DocPageComponent), preload: { doc }, preloadKeep: true }
  ],
  withPreloads(),
  withPreloadCache()
));
defineRouterOutlet();

// After a login or a logout: router.refresh() forgets the values of every entry`
};

/**
 * The snippet `main.ts` of a router keeping the page of a list, shown by the API reference of router and the router
 * pattern.
 */
export const KEEP_ALIVE: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import { provideRoot } from '@xaendar/di';
import { defineRouterOutlet, provideRouter, withKeepAlive } from '@xaendar/router';
import { loadSignals } from '@xaendar/signals';

loadSignals();
await provideRoot(provideRouter(
  [
    // Set aside when left: its filters and its scroll are there on return
    { path: 'products', load: () => import('./app/products-page.xd.component').then(module => module.ProductsPageComponent), keepAlive: true },
    { path: 'products/:id', load: () => import('./app/product-page.xd.component').then(module => module.ProductPageComponent) }
  ],
  // At most 5 pages, 10 without it
  withKeepAlive({ max: 5 })
));
defineRouterOutlet();`
};

/**
 * The snippet dropping the pages kept at the logout, shown by the API reference of router.
 */
export const DROP_KEPT_PAGES: SourceFile = {
  name: 'app-header.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { dropKeptPages, Router } from '@xaendar/router';

@WebComponent({
  selector: 'app-header',
  templateUrl: './app-header.xd.component.html'
})
export class AppHeaderComponent extends CustomElement {
  @Inject(Router)
  private accessor router!: Router;

  public async logout(): Promise<void> {
    await fetch('/api/logout', { method: 'POST' });
    await this.router.navigate('/login');
    // After the navigation: the page it left is kept too
    dropKeptPages(this.router);
  }
}`
};

/**
 * The snippet `main.ts` of a router giving a route its providers, shown by the API reference of router and the router
 * pattern.
 */
export const ROUTE_PROVIDERS: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import { provideRoot } from '@xaendar/di';
import { type CanActivate, defineRouterOutlet, defineRoutes, provideRouter, withGuards, withRouteProviders } from '@xaendar/router';
import { loadSignals } from '@xaendar/signals';
import { AdminStore } from './app/admin/admin.store';

// The guard of the route reads its providers: the same AdminStore its pages inject
const loaded: CanActivate = async ({ inject }) => {
  await inject(AdminStore).load();
  return true;
};

const routes = defineRoutes([
  // One AdminStore while the path stays below /admin, disposed of once a page out of it is shown
  { path: 'admin', providers: [AdminStore], canActivate: [loaded], children: [
    { path: 'users', load: () => import('./app/admin/users-page.xd.component').then(module => module.UsersPageComponent) },
    { path: 'settings', load: () => import('./app/admin/settings-page.xd.component').then(module => module.SettingsPageComponent) }
  ] }
]);

loadSignals();
await provideRoot(provideRouter(routes, withGuards(), withRouteProviders()));
defineRouterOutlet();

// In UsersPageComponent and SettingsPageComponent: @Inject(AdminStore) public accessor store!: AdminStore;`
};

/**
 * The snippet `app.xd.component.ts` showing the navigation in progress, shown by the API reference of router.
 */
export const PROGRESS: SourceFile = {
  name: 'app.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { Router } from '@xaendar/router';

@WebComponent({
  selector: 'ex-app',
  templateUrl: './app.xd.component.html'
})
export class AppComponent extends CustomElement {
  @Inject(Router)
  public accessor router!: Router;

  /**
   * Whether a navigation runs its guards, preloads or lazy loading: the previous page stays meanwhile.
   */
  public busy(): boolean {
    return this.router.navigating() !== null;
  }
}

// In the template: <main aria-busy="{busy()}"><xd-router-outlet></xd-router-outlet></main>`
};

/**
 * The snippet `user.routes.ts` with an error page, shown by the API reference of router.
 */
export const ERROR_PAGES: SourceFile = {
  name: 'user.routes.ts',
  lang: 'ts',
  code: `import { defineRoutes, isNotFound, notFound, type Preload } from '@xaendar/router';
import { UserErrorPageComponent } from './users/user-error-page.xd.component';
import { UserApi, type User } from './users/user.api';

const user: Preload<User, 'users/:id'> = async ({ params, inject, signal }) => {
  const found = await inject(UserApi).get(params.id, { signal });
  if (!found) {
    throw notFound(\`No user \${params.id}\`);
  }

  return found;
};

export const routes = defineRoutes([
  {
    path: 'users/:id',
    load: () => import('./users/user-page.xd.component').then(module => module.UserPageComponent),
    // Shown in place of the page, at its URL, when a guard, a preload or the loading of the route throws
    errorComponent: UserErrorPageComponent,
    errorTitle: ({ params, error }) => isNotFound(error) ? \`No user \${params.id}\` : 'Something went wrong',
    preload: { user }
  }
]);

// main.ts, for the routes declaring none: provideRouter(routes, withPreloads(), withErrorComponent(AppErrorPageComponent))`
};

/**
 * The snippet `user-error-page.xd.component.ts`, shown by the API reference of router.
 */
export const ERROR_PAGE: SourceFile = {
  name: 'user-error-page.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { isNotFound, Router } from '@xaendar/router';

@WebComponent({
  selector: 'ex-user-error-page',
  templateUrl: './user-error-page.xd.component.html'
})
export class UserErrorPageComponent extends CustomElement {
  @Inject(Router)
  public accessor router!: Router;

  /**
   * Whether the user does not exist, rather than the request failing.
   */
  public missing(): boolean {
    return isNotFound(this.router.error());
  }

  /**
   * Tries the navigation again: its guards and preloads run again, a new error page shown if they fail again.
   */
  public retry(): void {
    void this.router.navigate(this.router.url(), { force: true });
  }
}`
};

/**
 * The snippet `app.routes.ts` with titles and meta, shown by the API reference of router.
 */
export const TITLES: SourceFile = {
  name: 'app.routes.ts',
  lang: 'ts',
  code: `import { defineRoutes, type Preload } from '@xaendar/router';
import { HomePageComponent } from './home-page.xd.component';
import { UserApi, type User } from './users/user.api';

// The data the routes carry for the application, checked in every route
declare module '@xaendar/router' {
  interface RouteMeta {
    readonly breadcrumb?: string;
  }
}

const user: Preload<User, 'users/:id'> = ({ params, inject }) => inject(UserApi).get(params.id);

export const routes = defineRoutes([
  { path: '', component: HomePageComponent, title: 'Home', meta: { breadcrumb: 'Home' } },
  {
    path: 'users/:id',
    load: () => import('./users/user-page.xd.component').then(module => module.UserPageComponent),
    preload: { user },
    // Read once the user is preloaded
    title: ({ preloaded }) => (preloaded.user as User).name
  }
]);

// main.ts: provideRouter(routes, withTitle(title => \`\${title} · Shop\`)) writes "Ada · Shop" to document.title
// A breadcrumb: router.matches().map(route => route.meta?.breadcrumb)`
};

/**
 * The snippet `main.ts` giving each page its head, shown by the API reference of router.
 */
export const PAGE_HEAD: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import { provideRoot } from '@xaendar/di';
import { defineRouterOutlet, provideRouter, withAnnouncer, withHead, withTitle } from '@xaendar/router';
import { loadSignals } from '@xaendar/signals';
import { routes } from './app/app.routes';

loadSignals();

await provideRoot(provideRouter(
  routes,
  withAnnouncer(),
  withTitle(title => \`\${title} · Shop\`),
  // The canonical URL, the metas and the structured data of each page, written on the server too, for the search
  // engines and the previews. url is the whole URL of the page, made with the origin given
  withHead(({ url, origin, title, error }) => error ? { meta: [{ name: 'robots', content: 'noindex' }] } : {
    lang: 'en',
    links: [
      { rel: 'canonical', href: url },
      { rel: 'preload', href: '/fonts/inter.woff2', as: 'font', type: 'font/woff2', crossorigin: 'anonymous' }
    ],
    meta: [
      { property: 'og:url', content: url },
      { property: 'og:title', content: title ?? 'Shop' },
      { property: 'og:image', content: \`\${origin}/images/cover.png\` }
    ],
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: title ?? 'Shop', url }]
  }, { origin: 'https://shop.example' })
));
defineRouterOutlet();`
};

/**
 * The snippet `main.ts` of a router with several features, shown by the API reference of router.
 */
export const FEATURES: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import { provideRoot } from '@xaendar/di';
import { defineRouterOutlet, provideRouter, withAnnouncer, withErrorComponent, withGuards, withTitle } from '@xaendar/router';
import { loadSignals } from '@xaendar/signals';
import { AppErrorPageComponent } from './app/app-error-page.xd.component';
import { routes } from './app/app.routes';

loadSignals();
// Each feature is bundled only when given: an application without guards leaves withGuards() out
await provideRoot(provideRouter(
  routes,
  withGuards(),
  withAnnouncer(),
  withErrorComponent(AppErrorPageComponent, { title: 'Something went wrong' }),
  withTitle(title => \`\${title} · Shop\`)
));
defineRouterOutlet();`
};

/**
 * The snippet `main.ts` of a router whose routes declare guards, shown by the API reference of router.
 */
export const GUARDED_MAIN: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import { provideRoot } from '@xaendar/di';
import { defineRouterOutlet, provideRouter, withAnnouncer, withGuards } from '@xaendar/router';
import { loadSignals } from '@xaendar/signals';
import { routes } from './app/app.routes';

loadSignals();
// The routes declare canActivate or redirectTo: without withGuards() the router refuses to start
await provideRoot(provideRouter(routes, withGuards(), withAnnouncer()));
defineRouterOutlet();`
};

/**
 * The snippet `main.ts` of a router whose routes declare preloads, shown by the API reference of router.
 */
export const PRELOADED_MAIN: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import { provideRoot } from '@xaendar/di';
import { defineRouterOutlet, provideRouter, withAnnouncer, withPreloads } from '@xaendar/router';
import { loadSignals } from '@xaendar/signals';
import { routes } from './app/app.routes';

loadSignals();
// The routes declare a preload: without withPreloads(), which includes withGuards(), the router refuses to start
await provideRoot(provideRouter(routes, withPreloads(), withAnnouncer()));
defineRouterOutlet();`
};

/**
 * The snippet `main.ts` with view transitions, shown by the API reference of router.
 */
export const VIEW_TRANSITIONS: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import { provideRoot } from '@xaendar/di';
import { defineRouterOutlet, provideRouter, withAnnouncer, withViewTransitions } from '@xaendar/router';
import { loadSignals } from '@xaendar/signals';
import { routes } from './app/app.routes';

loadSignals();
// Every navigation animated where the browser has view transitions, the first URL excepted
await provideRoot([...provideRouter(routes, withAnnouncer(), withViewTransitions())]);
defineRouterOutlet();

// One navigation without: router.navigate('/search?q=shoes', { viewTransition: false })
// Only the ones asking for it: withViewTransitions({ onDemand: true }), then navigate(path, { viewTransition: true })`
};

/**
 * The snippet `entry-server.ts` rendering the routes on the server, shown by the page patterns/router.
 */
export const SERVER_ENTRY: SourceFile = {
  name: 'entry-server.ts',
  lang: 'ts',
  code: `// src/entry-server.ts: the server DOM first, then the router and the components, imported once it is installed
import type { RenderedPage } from '@xaendar/common';
import { loadSignals } from '@xaendar/signals';
import { loadServerDom } from '@xaendar/ssr/dom';

loadSignals();
loadServerDom();

const { renderPage, renderToStream } = await import('@xaendar/ssr');
const { provideRoot } = await import('@xaendar/di');
const { defineRouterOutlet, provideRouter, withPreloads } = await import('@xaendar/router');
const { routes } = await import('./app.routes');
const { AppComponent } = await import('./app/app.xd.component');

// The same routes, features and providers as main.ts: each page gets its own router, started on the URL of the request
await provideRoot(provideRouter(routes, withPreloads()));
defineRouterOutlet();

export function render(url: string, request?: Request): Promise<RenderedPage> {
  // html, status (302, 403, 404, 500 or the status of the route), location of a redirect, title of the route
  // The preloads of the route are waited for; without a request, for xd prerender, the page is whole
  return (request ? renderToStream : renderPage)(AppComponent, undefined, { url, request, signal: AbortSignal.timeout(10_000) });
}

// Read by xd prerender with "prerender": true
export { routes };
export const prerenderParams = {
  '/products/:id': async () => (await listProducts()).map(({ id }) => ({ id }))
};`
};

/**
 * The snippet `xaendar.json` of an application rendering its routes on the server, shown by the pages patterns/router
 * and tools/ssr/deployment.
 */
export const SERVER_CONFIG: SourceFile = {
  name: 'xaendar.json',
  lang: 'json',
  code: `{
  "customElements": ["xd-router-outlet"],
  "ssr": {
    "entry": "src/entry-server",
    "prerender": true
  }
}`
};

/**
 * The snippet of a route table answering its own statuses on the server, shown by the page patterns/router.
 */
export const SERVER_STATUS: SourceFile = {
  name: 'app.routes.ts',
  lang: 'ts',
  code: `const product: Preload<Product, 'products/:id'> = async ({ params, inject }) => (await inject(Api).product(params.id)) ?? throwNotFound();

export const routes = defineRoutes([
  { path: '', component: HomePageComponent },
  { path: 'shop', redirectTo: '/products' },          // 302, Location: /products
  { path: 'products/:id', component: ProductPageComponent, errorComponent: ProductErrorComponent, preload: { product } },
  { path: 'old-catalog', component: GonePageComponent, status: 410 },
  { path: '**', component: NotFoundPageComponent, status: 404 } // and 404.html when prerendered
]);

function throwNotFound(): never {
  throw notFound();                                    // the error page, answered 404 (500 for another error)
}`
};


/**
 * The snippet `main.ts` tracing the guards while developing, shown by the API reference of router.
 */
export const GUARD_TRACE: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import { provideRoot } from '@xaendar/di';
import { defineRouterOutlet, provideRouter, withGuardTrace, withPreloads } from '@xaendar/router';
import { loadSignals } from '@xaendar/signals';
import { routes } from './app/app.routes';

loadSignals();
// Only while developing: the production build leaves the feature out
await provideRoot(provideRouter(routes, withPreloads(), ...(import.meta.env.DEV ? [withGuardTrace()] : [])));
defineRouterOutlet();

// The console, for a link to /admin/users the guard of /admin sends to the login:
// [router] /admin/users: canMatch of "/admin" → true
// [router] /admin/users: canActivate of "/admin" → redirect "/login" (12 ms)
// [router] /login: preload "providers" of "/login" → loaded (48 ms)`
};

/**
 * The snippet `languages.ts` of an application served below a path for each language, shown by the API reference and the
 * guide of the router.
 */
export const SWITCH_BASE: SourceFile = {
  name: 'languages.ts',
  lang: 'ts',
  code: `import { provideRoot } from '@xaendar/di';
import { provideRouter, switchBase, withBases } from '@xaendar/router';
import { routes } from './app.routes';
import { loadTexts } from './app.texts';

// /en/users and /it/users are the page of one route, 'users'
await provideRoot(provideRouter(routes, withBases({ en: '/en/', it: '/it/' }, async key => {
  // Awaited before the URL and the page change: if it fails, everything stays as it was
  await loadTexts(key);
  document.documentElement.lang = key;
})));

// From /en/users?page=2 to /it/users?page=2, keeping the elements, the scroll and the focus
await switchBase(router, 'it');`
};
