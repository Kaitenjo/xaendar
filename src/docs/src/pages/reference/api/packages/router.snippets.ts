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
import { defineRouterOutlet, provideRouter } from '@xaendar/router';
import { loadSignals } from '@xaendar/signals';
import { routes } from './app/app.routes';

loadSignals();
// The root starts the router: the promise waits for the routes of the current URL, lazy ones loaded
await provideRoot([...provideRouter(routes)]);
// Before an outlet connects
defineRouterOutlet();

await import('./app/app.xd.component');`
};

/**
 * The snippet `user-page.xd.component.ts`, shown by the API reference of router.
 */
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
   * The current URL is refused ('same-url') unless forced: force creates the elements of the routes again.
   */
  public reload(): void {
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
