import type { ApiPackage } from '../api.data';
import { TYPED_LINK, TYPED_ROUTES } from '../../../patterns/router/router.snippets';
import { BREADCRUMB, PAGE_RESPONSE, PREFETCH, GUARD_TRACE, ADMIN_LAYOUT, APP_SHELL, AUTH_GUARD, DASHBOARDS, DROP_KEPT_PAGES, EXTERNAL_REDIRECT, QUERY_PARAM, ERROR_PAGE, ERROR_PAGES, FEATURES, GUARDED_MAIN, KEEP_ALIVE, MAIN, NAVIGATE, OUTCOMES, PLAIN_ELEMENT, PRELOAD, PRELOAD_KEEP, PROGRESS, QUERY_HANDLING, REDIRECTS, ROUTE_PROVIDERS, ROUTES_TABLE, ROUTES_TOKEN, PAGE_HEAD, SWITCH_BASE, TITLES, UNSAVED_CHANGES, USER_PAGE, VIEW_TRANSITIONS, PRELOADED_MAIN } from './router.snippets';

/**
 * The symbols of `@xaendar/router`.
 */
export const ROUTER_API: ApiPackage = {
  name: '@xaendar/router',
  symbols: [
    {
      name: 'Router',
      kind: 'class',
      signature: [
        'class Router {',
        '  readonly url: Getter<string>;',
        '  readonly path: Getter<string>;',
        '  readonly params: Getter<Readonly<Record<string, string>>>;',
        '  readonly query: Getter<Readonly<Record<string, string>>>;',
        '  readonly queryAll: Getter<Readonly<Record<string, readonly string[]>>>;',
        '  readonly hash: Getter<string>;',
        '  readonly data: Getter<unknown>;',
        '  readonly matches: Getter<readonly Route[]>;',
        '  readonly preloaded: Getter<Readonly<Record<string, unknown>>>;',
        '  readonly navigating: Getter<PendingNavigation | null>;',
        '  readonly error: Getter<unknown>;',
        '  readonly title: Getter<string | undefined>;',
        '  constructor();',
        '  start(): Promise<void> | undefined;',
        '  navigate<const Target extends ProposedTarget>(target: RouteTarget<Target>, options?: NavigateOptions): Promise<NavigationOutcome>;',
        '  href<const Target extends ProposedTarget>(target: RouteTarget<Target>, options?: HrefOptions): string;',
        '  isActive<const Target extends ProposedTarget>(target: ActiveTarget<Target>, options?: { readonly exact?: boolean }): boolean;',
        '  refresh(): Promise<NavigationOutcome>;',
        '  cancel(): boolean;',
        '  [Symbol.dispose](): void;',
        '}'
      ].join('\n'),
      members: [
        {
          name: 'url',
          group: 'properties',
          signature: 'readonly url: Getter<string>'
        },
        {
          name: 'path',
          group: 'properties',
          signature: 'readonly path: Getter<string>'
        },
        {
          name: 'params',
          group: 'properties',
          signature: 'readonly params: Getter<Readonly<Record<string, string>>>'
        },
        {
          name: 'query',
          group: 'properties',
          signature: 'readonly query: Getter<Readonly<Record<string, string>>>'
        },
        {
          name: 'queryAll',
          group: 'properties',
          signature: 'readonly queryAll: Getter<Readonly<Record<string, readonly string[]>>>'
        },
        {
          name: 'hash',
          group: 'properties',
          signature: 'readonly hash: Getter<string>'
        },
        {
          name: 'data',
          group: 'properties',
          signature: 'readonly data: Getter<unknown>'
        },
        {
          name: 'matches',
          group: 'properties',
          signature: 'readonly matches: Getter<readonly Route[]>'
        },
        {
          name: 'preloaded',
          group: 'properties',
          signature: 'readonly preloaded: Getter<Readonly<Record<string, unknown>>>',
          snippets: [PRELOAD]
        },
        {
          name: 'navigating',
          group: 'properties',
          signature: 'readonly navigating: Getter<PendingNavigation | null>',
          snippets: [PROGRESS]
        },
        {
          name: 'error',
          group: 'properties',
          signature: 'readonly error: Getter<unknown>',
          snippets: [ERROR_PAGE]
        },
        {
          name: 'title',
          group: 'properties',
          signature: 'readonly title: Getter<string | undefined>'
        },
        {
          name: 'start',
          group: 'methods',
          signature: 'start(): Promise<void> | undefined'
        },
        {
          name: 'navigate',
          group: 'methods',
          signature: 'navigate<const Target extends ProposedTarget>(target: RouteTarget<Target>, options?: NavigateOptions): Promise<NavigationOutcome>',
          snippets: [NAVIGATE, OUTCOMES]
        },
        {
          name: 'href',
          group: 'methods',
          signature: 'href<const Target extends ProposedTarget>(target: RouteTarget<Target>, options?: HrefOptions): string'
        },
        {
          name: 'isActive',
          group: 'methods',
          signature: 'isActive<const Target extends ProposedTarget>(target: ActiveTarget<Target>, options?: { readonly exact?: boolean }): boolean'
        },
        {
          name: 'refresh',
          group: 'methods',
          signature: 'refresh(): Promise<NavigationOutcome>'
        },
        {
          name: 'cancel',
          group: 'methods',
          signature: 'cancel(): boolean'
        },
        {
          name: '[Symbol.dispose]',
          group: 'methods',
          signature: '[Symbol.dispose](): void'
        }
      ],
      usage: [
        { key: 'reading', snippets: [USER_PAGE, 'api/router/user-page.xd.component.html'] },
        { key: 'links', snippets: [APP_SHELL, 'api/router/app.xd.component.html'] },
        { key: 'navigating', snippets: [NAVIGATE] },
        { key: 'typed', snippets: [TYPED_ROUTES, TYPED_LINK] },
        { key: 'guarding', snippets: [AUTH_GUARD] },
        { key: 'preloading', snippets: [PRELOAD] },
        { key: 'progress', snippets: [PROGRESS] },
        { key: 'errors', snippets: [ERROR_PAGES, ERROR_PAGE] },
        { key: 'scroll' },
        { key: 'kept' },
        { key: 'withoutCore', snippets: [PLAIN_ELEMENT] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'provideRouter',
      kind: 'function',
      signature: 'function provideRouter(routes: readonly Route[], ...features: readonly RouterFeature[]): readonly Provider[]',
      members: [
        {
          name: 'routes',
          group: 'parameters',
          signature: 'routes: readonly Route[]'
        },
        {
          name: 'features',
          group: 'parameters',
          signature: '...features: readonly RouterFeature[]'
        }
      ],
      usage: [
        { key: 'startup', snippets: [MAIN] },
        { key: 'features', snippets: [FEATURES] },
        { key: 'navigationApi' }
      ],
      guides: ['patterns/router', 'dependency-injection/initializers']
    },
    {
      name: 'defineRoutes',
      kind: 'function',
      signature: 'function defineRoutes<const Routes extends readonly Route[]>(routes: Routes): Routes',
      members: [
        {
          name: 'routes',
          group: 'parameters',
          signature: 'routes: Routes'
        }
      ],
      usage: [
        { key: 'table', snippets: [ROUTES_TABLE] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'Register',
      kind: 'type',
      signature: 'interface Register {}',
      usage: [
        { key: 'registering', snippets: [TYPED_ROUTES] },
        { key: 'unchecked' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'RegisteredRoutes',
      kind: 'type',
      signature: 'type RegisteredRoutes = Register extends { readonly routes: infer Routes extends readonly Route[] } ? Routes : readonly Route[];',
      guides: ['patterns/router']
    },
    {
      name: 'RouteTarget',
      kind: 'type',
      signature: 'type RouteTarget<Target extends string, Routes = RegisteredRoutes> =\n  Target extends … ? Target : `No route matches "${Target}"`;',
      usage: [
        { key: 'checked', snippets: [TYPED_LINK] },
        { key: 'limits' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'ActiveTarget',
      kind: 'type',
      signature: 'type ActiveTarget<Target extends string, Routes = RegisteredRoutes> =\n  Target extends … ? Target : `No route matches "${Target}"`;',
      guides: ['patterns/router']
    },
    {
      name: 'ProposedTarget',
      kind: 'type',
      signature: 'type ProposedTarget<Routes = RegisteredRoutes> = (string & {}) | \'/\' | \'/users\' | \'/users/new\' | …;',
      guides: ['patterns/router']
    },
    {
      name: 'RoutePattern',
      kind: 'type',
      signature: 'type RoutePattern<Routes = RegisteredRoutes> = \'\' | \'users/:id\' | \'users/:id/edit\' | …;',
      guides: ['patterns/router']
    },
    {
      name: 'RouteParams',
      kind: 'type',
      signature: 'type RouteParams<Path extends string> = string extends Path\n  ? Readonly<Record<string, string>>\n  : { readonly [Name in …]: string };',
      usage: [
        { key: 'callbacks', snippets: [TYPED_ROUTES] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'Route',
      kind: 'type',
      signature: 'type Route = ViewRoute | RedirectRoute;',
      usage: [
        { key: 'matching', snippets: [ROUTES_TABLE] },
        { key: 'layouts', snippets: ['api/router/admin-layout.xd.component.html', ADMIN_LAYOUT] },
        { key: 'guards', snippets: [AUTH_GUARD] },
        { key: 'redirects', snippets: [REDIRECTS] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'ViewRoute',
      kind: 'type',
      signature: [
        'type ViewRoute = {',
        '  readonly path: string;',
        '  readonly canMatch?: readonly CanMatch[];',
        '  readonly prerender?: boolean;',
        '  readonly component?: CustomElementConstructor;',
        '  readonly load?: () => Promise<CustomElementConstructor>;',
        '  readonly children?: readonly Route[];',
        '  readonly providers?: readonly Provider[];',
        '  readonly canActivate?: readonly CanActivate[];',
        '  readonly canDeactivate?: readonly CanDeactivate[];',
        '  readonly preload?: Preloads;',
        '  readonly preloadOn?: readonly string[] | true;',
        '  readonly preloadKeep?: number | true;',
        '  readonly keepAlive?: true;',
        '  readonly errorComponent?: CustomElementConstructor;',
        '  readonly errorTitle?: string | RouteTitle;',
        '  readonly title?: string | RouteTitle;',
        '  readonly status?: number;',
        '  readonly headers?: RouteHeaders;',
        '  readonly meta?: RouteMeta;',
        '  readonly redirectTo?: never;',
        '};'
      ].join('\n'),
      members: [
        {
          name: 'path',
          group: 'properties',
          signature: 'readonly path: string'
        },
        {
          name: 'canMatch',
          group: 'properties',
          signature: 'readonly canMatch?: readonly CanMatch[]'
        },
        {
          name: 'prerender',
          group: 'properties',
          signature: 'readonly prerender?: boolean'
        },
        {
          name: 'component',
          group: 'properties',
          signature: 'readonly component?: CustomElementConstructor'
        },
        {
          name: 'load',
          group: 'properties',
          signature: 'readonly load?: () => Promise<CustomElementConstructor>'
        },
        {
          name: 'children',
          group: 'properties',
          signature: 'readonly children?: readonly Route[]'
        },
        {
          name: 'providers',
          group: 'properties',
          signature: 'readonly providers?: readonly Provider[]'
        },
        {
          name: 'canActivate',
          group: 'properties',
          signature: 'readonly canActivate?: readonly CanActivate[]'
        },
        {
          name: 'canDeactivate',
          group: 'properties',
          signature: 'readonly canDeactivate?: readonly CanDeactivate[]'
        },
        {
          name: 'preload',
          group: 'properties',
          signature: 'readonly preload?: Preloads'
        },
        {
          name: 'preloadOn',
          group: 'properties',
          signature: 'readonly preloadOn?: readonly string[] | true'
        },
        {
          name: 'preloadKeep',
          group: 'properties',
          signature: 'readonly preloadKeep?: number | true'
        },
        {
          name: 'keepAlive',
          group: 'properties',
          signature: 'readonly keepAlive?: true'
        },
        {
          name: 'errorComponent',
          group: 'properties',
          signature: 'readonly errorComponent?: CustomElementConstructor'
        },
        {
          name: 'errorTitle',
          group: 'properties',
          signature: 'readonly errorTitle?: string | RouteTitle'
        },
        {
          name: 'title',
          group: 'properties',
          signature: 'readonly title?: string | RouteTitle'
        },
        {
          name: 'status',
          group: 'properties',
          signature: 'readonly status?: number'
        },
        {
          name: 'headers',
          group: 'properties',
          signature: 'readonly headers?: RouteHeaders'
        },
        {
          name: 'meta',
          group: 'properties',
          signature: 'readonly meta?: RouteMeta'
        }
      ],
      usage: [
        { key: 'table', snippets: [ROUTES_TABLE] },
        { key: 'preload', snippets: [PRELOAD] },
        { key: 'providers', snippets: [ROUTE_PROVIDERS] },
        { key: 'errors', snippets: [ERROR_PAGES] },
        { key: 'titles', snippets: [TITLES] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'RedirectRoute',
      kind: 'type',
      signature: [
        'type RedirectRoute = {',
        '  readonly path: string;',
        '  readonly canMatch?: readonly CanMatch[];',
        '  readonly redirectTo: string;',
        '  readonly prerender?: boolean;',
        '  readonly component?: never;',
        '  readonly load?: never;',
        '  readonly children?: never;',
        '  readonly canActivate?: never;',
        '  readonly canDeactivate?: never;',
        '  readonly providers?: never;',
        '  readonly preload?: never;',
        '  readonly preloadOn?: never;',
        '  readonly preloadKeep?: never;',
        '  readonly keepAlive?: never;',
        '  readonly errorComponent?: never;',
        '  readonly errorTitle?: never;',
        '  readonly status?: RedirectStatus;',
        '  readonly title?: never;',
        '  readonly headers?: never;',
        '  readonly meta?: never;',
        '};'
      ].join('\n'),
      members: [
        {
          name: 'path',
          group: 'properties',
          signature: 'readonly path: string'
        },
        {
          name: 'canMatch',
          group: 'properties',
          signature: 'readonly canMatch?: readonly CanMatch[]'
        },
        {
          name: 'prerender',
          group: 'properties',
          signature: 'readonly prerender?: boolean'
        },
        {
          name: 'redirectTo',
          group: 'properties',
          signature: 'readonly redirectTo: string'
        },
        {
          name: 'status',
          group: 'properties',
          signature: 'readonly status?: RedirectStatus'
        }
      ],
      usage: [
        { key: 'examples', snippets: [REDIRECTS] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'CanMatch',
      kind: 'type',
      signature: 'type CanMatch<Path extends string = string> = {\n  bivariance(context: GuardContext<Path>): MaybeAsync<GuardResult>;\n}[\'bivariance\'];',
      usage: [
        { key: 'samePath', snippets: [DASHBOARDS] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'CanActivate',
      kind: 'type',
      signature: 'type CanActivate<Path extends string = string> = {\n  bivariance(context: GuardContext<Path>): MaybeAsync<GuardResult>;\n}[\'bivariance\'];',
      usage: [
        { key: 'signedIn', snippets: [AUTH_GUARD] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'CanDeactivate',
      kind: 'type',
      signature: 'type CanDeactivate<Element extends globalThis.Element = HTMLElement, Path extends string = string> = {\n  bivariance(element: Element | undefined, context: GuardContext<string, Path>): MaybeAsync<GuardResult>;\n}[\'bivariance\'];',
      usage: [
        { key: 'unsaved', snippets: [UNSAVED_CHANGES] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'GuardContext',
      kind: 'type',
      signature: [
        'type GuardContext<Path extends string = string, FromPath extends string = string> = {',
        '  readonly url: string;',
        '  readonly path: string;',
        '  readonly params: RouteParams<Path>;',
        '  readonly query: Readonly<Record<string, string>>;',
        '  readonly data: unknown;',
        '  readonly from: {',
        '    readonly url: string;',
        '    readonly path: string;',
        '    readonly params: RouteParams<FromPath>;',
        '  };',
        '  readonly navigationType: NavigationType | \'initial\';',
        '  readonly route: Route;',
        '  readonly matches: readonly Route[];',
        '  readonly inject: GuardInject;',
        '  readonly signal: AbortSignal;',
        '  readonly request: Request | undefined;',
        '  readonly response: PageResponse | undefined;',
        '};'
      ].join('\n'),
      members: [
        {
          name: 'url',
          group: 'properties',
          signature: 'readonly url: string'
        },
        {
          name: 'path',
          group: 'properties',
          signature: 'readonly path: string'
        },
        {
          name: 'params',
          group: 'properties',
          signature: 'readonly params: RouteParams<Path>'
        },
        {
          name: 'query',
          group: 'properties',
          signature: 'readonly query: Readonly<Record<string, string>>'
        },
        {
          name: 'data',
          group: 'properties',
          signature: 'readonly data: unknown'
        },
        {
          name: 'from',
          group: 'properties',
          signature: 'readonly from: { readonly url: string; readonly path: string; readonly params: RouteParams<FromPath> }'
        },
        {
          name: 'navigationType',
          group: 'properties',
          signature: 'readonly navigationType: NavigationType | \'initial\''
        },
        {
          name: 'route',
          group: 'properties',
          signature: 'readonly route: Route'
        },
        {
          name: 'matches',
          group: 'properties',
          signature: 'readonly matches: readonly Route[]'
        },
        {
          name: 'inject',
          group: 'properties',
          signature: 'readonly inject: GuardInject'
        },
        {
          name: 'signal',
          group: 'properties',
          signature: 'readonly signal: AbortSignal'
        },
        {
          name: 'request',
          group: 'properties',
          signature: 'readonly request: Request | undefined'
        },
        {
          name: 'response',
          group: 'properties',
          signature: 'readonly response: PageResponse | undefined'
        }
      ],
      usage: [
        { key: 'injecting', snippets: [AUTH_GUARD] },
        { key: 'responding', snippets: [PAGE_RESPONSE] }
      ],
      guides: ['patterns/router', 'dependency-injection/overview']
    },
    {
      name: 'PageResponse',
      kind: 'type',
      signature: [
        'type PageResponse = {',
        '  status: number | undefined;',
        '  readonly headers: Headers;',
        '};'
      ].join('\n'),
      members: [
        { name: 'status', group: 'properties', signature: 'status: number | undefined' },
        { name: 'headers', group: 'properties', signature: 'readonly headers: Headers' }
      ],
      usage: [
        { key: 'responding', snippets: [PAGE_RESPONSE] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'GuardInject',
      kind: 'type',
      signature: [
        'type GuardInject = {',
        '  <Value extends readonly unknown[]>(token: Token<Value>, options: { readonly merge: true; readonly optional?: boolean }): Value;',
        '  <Value>(token: Token<Value>, options?: { readonly optional?: false; readonly merge?: false }): Value;',
        '  <Value>(token: Token<Value>, options?: { readonly optional?: boolean; readonly merge?: false }): Value | undefined;',
        '};'
      ].join('\n'),
      guides: ['patterns/router', 'dependency-injection/overview']
    },
    {
      name: 'GuardResult',
      kind: 'type',
      signature: 'type GuardResult = boolean | string | RedirectCommand;',
      guides: ['patterns/router']
    },
    {
      name: 'RedirectCommand',
      kind: 'type',
      signature: [
        'type RedirectCommand = {',
        '  readonly path: string;',
        '  readonly options?: Pick<NavigateOptions, \'query\' | \'queryHandling\' | \'data\' | \'replace\'>;',
        '  readonly status?: RedirectStatus;',
        '} | ExternalRedirect;'
      ].join('\n'),
      members: [
        {
          name: 'path',
          group: 'properties',
          signature: 'readonly path: string'
        },
        {
          name: 'options',
          group: 'properties',
          signature: 'readonly options?: Pick<NavigateOptions, \'query\' | \'queryHandling\' | \'data\' | \'replace\'>'
        },
        {
          name: 'status',
          group: 'properties',
          signature: 'readonly status?: RedirectStatus'
        }
      ],
      usage: [
        { key: 'login', snippets: [AUTH_GUARD] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'ExternalRedirect',
      kind: 'type',
      signature: [
        'type ExternalRedirect = {',
        '  readonly url: string;',
        '  readonly status?: RedirectStatus;',
        '};'
      ].join('\n'),
      members: [
        {
          name: 'url',
          group: 'properties',
          signature: 'readonly url: string'
        },
        {
          name: 'status',
          group: 'properties',
          signature: 'readonly status?: RedirectStatus'
        }
      ],
      usage: [
        { key: 'provider', snippets: [EXTERNAL_REDIRECT] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'RedirectStatus',
      kind: 'type',
      signature: 'type RedirectStatus = 301 | 302 | 303 | 307 | 308;',
      guides: ['patterns/router']
    },
    {
      name: 'Preload',
      kind: 'type',
      signature: 'type Preload<Value = unknown, Path extends string = string> = {\n  bivariance(\n    context: GuardContext<Path>,\n    parent: () => Promise<Readonly<Record<string, unknown>>>\n  ): MaybeAsync<Value>;\n}[\'bivariance\'];',
      usage: [
        { key: 'loading', snippets: [PRELOAD] },
        { key: 'parent' },
        { key: 'rerun' },
        { key: 'errors' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'Preloads',
      kind: 'type',
      signature: 'type Preloads = Readonly<Record<string, Preload>>;',
      guides: ['patterns/router']
    },
    {
      name: 'MaybeAsync',
      kind: 'type',
      signature: 'type MaybeAsync<Value> = Value | PromiseLike<Value>;'
    },
    {
      name: 'ROUTES',
      kind: 'constant',
      signature: 'const ROUTES: DIToken<readonly Route[]>',
      usage: [
        { key: 'reading', snippets: [ROUTES_TOKEN] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'defineRouterOutlet',
      kind: 'function',
      signature: 'function defineRouterOutlet(registry?: CustomElementRegistry): void',
      members: [
        {
          name: 'registry',
          group: 'parameters',
          signature: 'registry?: CustomElementRegistry'
        }
      ],
      usage: [
        { key: 'defining', snippets: [MAIN, 'api/router/xaendar.json'] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'RouterOutlet',
      kind: 'class',
      signature: 'class RouterOutlet extends HTMLElement {\n  depth: number;\n  connectedCallback(): void;\n  disconnectedCallback(): void;\n}',
      members: [
        {
          name: 'depth',
          group: 'properties',
          signature: 'depth: number'
        },
        {
          name: 'connectedCallback',
          group: 'methods',
          signature: 'connectedCallback(): void'
        },
        {
          name: 'disconnectedCallback',
          group: 'methods',
          signature: 'disconnectedCallback(): void'
        }
      ],
      usage: [
        { key: 'nested', snippets: ['api/router/app.xd.component.html', 'api/router/admin-layout.xd.component.html'] },
        { key: 'destroyed' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'ROUTER_OUTLET_TAG',
      kind: 'constant',
      signature: 'const ROUTER_OUTLET_TAG = \'xd-router-outlet\'',
      guides: ['patterns/router']
    },
    {
      name: 'NavigateOptions',
      kind: 'type',
      signature: 'type NavigateOptions = HrefOptions & {\n  readonly data?: unknown;\n  readonly replace?: boolean;\n  readonly force?: boolean;\n  readonly viewTransition?: boolean;\n  readonly scroll?: \'auto\' | \'preserve\';\n};',
      members: [
        {
          name: 'query',
          group: 'options',
          signature: 'readonly query?: QueryInput'
        },
        {
          name: 'queryHandling',
          group: 'options',
          signature: 'readonly queryHandling?: QueryHandling'
        },
        {
          name: 'data',
          group: 'options',
          signature: 'readonly data?: unknown'
        },
        {
          name: 'replace',
          group: 'options',
          signature: 'readonly replace?: boolean'
        },
        {
          name: 'force',
          group: 'options',
          signature: 'readonly force?: boolean'
        },
        {
          name: 'viewTransition',
          group: 'options',
          signature: 'readonly viewTransition?: boolean'
        },
        {
          name: 'scroll',
          group: 'options',
          signature: "readonly scroll?: 'auto' | 'preserve'"
        }
      ],
      usage: [
        { key: 'navigating', snippets: [NAVIGATE] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'HrefOptions',
      kind: 'type',
      signature: 'type HrefOptions = {\n  readonly query?: QueryInput;\n  readonly queryHandling?: QueryHandling;\n};',
      members: [
        {
          name: 'query',
          group: 'options',
          signature: 'readonly query?: QueryInput'
        },
        {
          name: 'queryHandling',
          group: 'options',
          signature: 'readonly queryHandling?: QueryHandling'
        }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'NavigationOutcome',
      kind: 'type',
      signature: 'type NavigationOutcome = \'done\' | \'same-url\' | \'cancelled\' | \'blocked\' | \'redirected\' | \'error\';',
      usage: [
        { key: 'handling', snippets: [OUTCOMES] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'PendingNavigation',
      kind: 'type',
      signature: [
        'type PendingNavigation = {',
        '  readonly url: string;',
        '  readonly path: string;',
        '  readonly navigationType: NavigationType | \'initial\';',
        '};'
      ].join('\n'),
      members: [
        {
          name: 'url',
          group: 'properties',
          signature: 'readonly url: string'
        },
        {
          name: 'path',
          group: 'properties',
          signature: 'readonly path: string'
        },
        {
          name: 'navigationType',
          group: 'properties',
          signature: 'readonly navigationType: NavigationType | \'initial\''
        }
      ],
      usage: [
        { key: 'progress', snippets: [PROGRESS] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'RouterFeature',
      kind: 'type',
      signature: 'type RouterFeature',
      guides: ['patterns/router']
    },
    {
      name: 'withGuards',
      kind: 'function',
      signature: 'function withGuards(): RouterFeature',
      usage: [
        { key: 'required', snippets: [GUARDED_MAIN] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'withPreloads',
      kind: 'function',
      signature: 'function withPreloads(): RouterFeature',
      usage: [
        { key: 'required', snippets: [PRELOADED_MAIN] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'withAnnouncer',
      kind: 'function',
      signature: 'function withAnnouncer(): RouterFeature',
      guides: ['patterns/router']
    },
    {
      name: 'withFocus',
      kind: 'function',
      signature: 'function withFocus(target?: string | (() => Element | null | undefined)): RouterFeature',
      members: [
        { name: 'target', group: 'parameters', signature: 'target?: string | (() => Element | null | undefined)' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'withBases',
      kind: 'function',
      signature: 'function withBases(bases: Readonly<Record<string, string>>, enter?: (key: string, base: string) => void | Promise<void>): RouterFeature',
      members: [
        { name: 'bases', group: 'parameters', signature: 'bases: Readonly<Record<string, string>>' },
        { name: 'enter', group: 'parameters', signature: 'enter?: (key: string, base: string) => void | Promise<void>' }
      ],
      usage: [{ key: 'languages', snippets: [SWITCH_BASE] }],
      guides: ['patterns/router', 'tools/internationalization']
    },
    {
      name: 'switchBase',
      kind: 'function',
      signature: 'function switchBase(router: Router, key: string, options?: SwitchBaseOptions): Promise<NavigationOutcome>',
      members: [
        { name: 'router', group: 'parameters', signature: 'router: Router' },
        { name: 'key', group: 'parameters', signature: 'key: string' },
        { name: 'options', group: 'parameters', signature: 'options?: SwitchBaseOptions' }
      ],
      usage: [{ key: 'languages', snippets: [SWITCH_BASE] }],
      guides: ['patterns/router', 'tools/internationalization']
    },
    {
      name: 'SwitchBaseOptions',
      kind: 'type',
      signature: 'type SwitchBaseOptions = Pick<NavigateOptions, \'replace\' | \'viewTransition\'>',
      guides: ['patterns/router']
    },
    {
      name: 'withServerPaths',
      kind: 'function',
      signature: 'function withServerPaths(...paths: readonly string[]): RouterFeature',
      members: [
        {
          name: 'paths',
          group: 'parameters',
          signature: '...paths: readonly string[]'
        }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'withChunkReload',
      kind: 'function',
      signature: 'function withChunkReload(): RouterFeature',
      guides: ['patterns/router']
    },
    {
      name: 'withPreloadCache',
      kind: 'function',
      signature: 'function withPreloadCache(): RouterFeature',
      usage: [
        { key: 'keep', snippets: [PRELOAD_KEEP] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'withKeepAlive',
      kind: 'function',
      signature: 'function withKeepAlive(options?: { readonly max?: number }): RouterFeature',
      members: [
        { name: 'options', group: 'parameters', signature: 'options?: { readonly max?: number }' }
      ],
      usage: [
        { key: 'keep', snippets: [KEEP_ALIVE] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'dropKeptPages',
      kind: 'function',
      signature: 'function dropKeptPages(router: Router): void',
      members: [
        { name: 'router', group: 'parameters', signature: 'router: Router' }
      ],
      usage: [
        { key: 'logout', snippets: [DROP_KEPT_PAGES] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'withRouteProviders',
      kind: 'function',
      signature: 'function withRouteProviders(): RouterFeature',
      usage: [
        { key: 'section', snippets: [ROUTE_PROVIDERS] }
      ],
      guides: ['patterns/router', 'dependency-injection/providers']
    },
    {
      name: 'withErrorComponent',
      kind: 'function',
      signature: 'function withErrorComponent(errorComponent: CustomElementConstructor, options?: { readonly title?: string | RouteTitle }): RouterFeature',
      members: [
        {
          name: 'errorComponent',
          group: 'parameters',
          signature: 'errorComponent: CustomElementConstructor'
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: { readonly title?: string | RouteTitle }'
        }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'withTitle',
      kind: 'function',
      signature: 'function withTitle(title: (title: string) => string): RouterFeature',
      members: [
        {
          name: 'title',
          group: 'parameters',
          signature: 'title: (title: string) => string'
        }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'withHead',
      kind: 'function',
      signature: 'function withHead(head: (context: HeadContext) => PageHead | undefined, options?: { readonly origin?: string }): RouterFeature',
      members: [
        {
          name: 'head',
          group: 'parameters',
          signature: 'head: (context: HeadContext) => PageHead | undefined'
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: { readonly origin?: string }'
        }
      ],
      usage: [
        { key: 'head', snippets: [PAGE_HEAD] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'withViewTransitions',
      kind: 'function',
      signature: 'function withViewTransitions(options?: { readonly onDemand?: boolean }): RouterFeature',
      members: [
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: { readonly onDemand?: boolean }'
        }
      ],
      usage: [
        { key: 'transitions', snippets: [VIEW_TRANSITIONS, 'api/router/view-transitions.css'] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'withGuardTrace',
      kind: 'function',
      signature: 'function withGuardTrace(report?: (trace: GuardTrace) => void): RouterFeature',
      members: [
        { name: 'report', group: 'parameters', signature: 'report?: (trace: GuardTrace) => void' }
      ],
      usage: [
        { key: 'trace', snippets: [GUARD_TRACE] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'GuardTrace',
      kind: 'type',
      signature: [
        'type GuardTrace = {',
        '  readonly kind: \'canMatch\' | \'canActivate\' | \'canDeactivate\' | \'preload\';',
        '  readonly route: Route;',
        '  readonly path: string;',
        '  readonly name: string | undefined;',
        '  readonly url: string;',
        '  readonly result: unknown;',
        '  readonly error: unknown;',
        '  readonly duration: number;',
        '};'
      ].join('\n'),
      members: [
        { name: 'kind', group: 'properties', signature: 'readonly kind: \'canMatch\' | \'canActivate\' | \'canDeactivate\' | \'preload\'' },
        { name: 'route', group: 'properties', signature: 'readonly route: Route' },
        { name: 'path', group: 'properties', signature: 'readonly path: string' },
        { name: 'name', group: 'properties', signature: 'readonly name: string | undefined' },
        { name: 'url', group: 'properties', signature: 'readonly url: string' },
        { name: 'result', group: 'properties', signature: 'readonly result: unknown' },
        { name: 'error', group: 'properties', signature: 'readonly error: unknown' },
        { name: 'duration', group: 'properties', signature: 'readonly duration: number' }
      ]
    },
    {
      name: 'RouteHeaders',
      kind: 'type',
      signature: 'type RouteHeaders = Readonly<Record<string, string>> & { readonly [Name in \'Content-Type\' | \'content-type\' | \'Location\' | \'location\' | …]?: never }',
      guides: ['patterns/router']
    },
    {
      name: 'RouteMeta',
      kind: 'type',
      signature: 'interface RouteMeta {}',
      usage: [
        { key: 'merging', snippets: [TITLES] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'TitleContext',
      kind: 'type',
      signature: [
        'type TitleContext<Path extends string = string> = {',
        '  readonly params: RouteParams<Path>;',
        '  readonly query: Readonly<Record<string, string>>;',
        '  readonly preloaded: Readonly<Record<string, unknown>>;',
        '  readonly error?: unknown;',
        '};'
      ].join('\n'),
      members: [
        {
          name: 'params',
          group: 'properties',
          signature: 'readonly params: RouteParams<Path>'
        },
        {
          name: 'query',
          group: 'properties',
          signature: 'readonly query: Readonly<Record<string, string>>'
        },
        {
          name: 'preloaded',
          group: 'properties',
          signature: 'readonly preloaded: Readonly<Record<string, unknown>>'
        },
        {
          name: 'error',
          group: 'properties',
          signature: 'readonly error?: unknown'
        }
      ],
      usage: [
        { key: 'titles', snippets: [TITLES] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'RouteTitle',
      kind: 'type',
      signature: 'type RouteTitle<Path extends string = string> = {\n  bivariance(context: TitleContext<Path>): string;\n}[\'bivariance\'];',
      usage: [
        { key: 'typed' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'HeadContext',
      kind: 'type',
      signature: [
        'type HeadContext = TitleContext & {',
        '  readonly path: string;',
        '  readonly matches: readonly Route[];',
        '  readonly title: string | undefined;',
        '  readonly error: unknown;',
        '  readonly origin: string;',
        '  readonly url: string;',
        '};'
      ].join('\n'),
      members: [
        { name: 'path', group: 'properties', signature: 'readonly path: string' },
        { name: 'matches', group: 'properties', signature: 'readonly matches: readonly Route[]' },
        { name: 'title', group: 'properties', signature: 'readonly title: string | undefined' },
        { name: 'error', group: 'properties', signature: 'readonly error: unknown' },
        { name: 'origin', group: 'properties', signature: 'readonly origin: string' },
        { name: 'url', group: 'properties', signature: 'readonly url: string' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'PageHead',
      kind: 'type',
      signature: [
        'type PageHead = {',
        '  readonly lang?: string;',
        '  readonly dir?: \'ltr\' | \'rtl\' | \'auto\';',
        '  readonly links?: readonly HeadLink[];',
        '  readonly meta?: readonly HeadMeta[];',
        '  readonly jsonLd?: readonly unknown[];',
        '};'
      ].join('\n'),
      members: [
        { name: 'lang', group: 'properties', signature: 'readonly lang?: string' },
        { name: 'dir', group: 'properties', signature: 'readonly dir?: \'ltr\' | \'rtl\' | \'auto\'' },
        { name: 'links', group: 'properties', signature: 'readonly links?: readonly HeadLink[]' },
        { name: 'meta', group: 'properties', signature: 'readonly meta?: readonly HeadMeta[]' },
        { name: 'jsonLd', group: 'properties', signature: 'readonly jsonLd?: readonly unknown[]' }
      ],
      usage: [
        { key: 'head', snippets: [PAGE_HEAD] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'HeadLink',
      kind: 'type',
      signature: [
        'type HeadLink = {',
        '  readonly rel: string;',
        '  readonly href: string;',
        '  readonly hreflang?: string;',
        '  readonly as?: string;',
        '  readonly type?: string;',
        '  readonly media?: string;',
        '  readonly sizes?: string;',
        '  readonly crossorigin?: string;',
        '  readonly fetchpriority?: string;',
        '  readonly imagesrcset?: string;',
        '  readonly imagesizes?: string;',
        '  readonly integrity?: string;',
        '  readonly referrerpolicy?: string;',
        '  readonly title?: string;',
        '};'
      ].join('\n'),
      members: [
        { name: 'rel', group: 'properties', signature: 'readonly rel: string' },
        { name: 'href', group: 'properties', signature: 'readonly href: string' },
        { name: 'hreflang', group: 'properties', signature: 'readonly hreflang?: string' },
        { name: 'as', group: 'properties', signature: 'readonly as?: string' },
        { name: 'type', group: 'properties', signature: 'readonly type?: string' },
        { name: 'media', group: 'properties', signature: 'readonly media?: string' },
        { name: 'sizes', group: 'properties', signature: 'readonly sizes?: string' },
        { name: 'crossorigin', group: 'properties', signature: 'readonly crossorigin?: string' },
        { name: 'fetchpriority', group: 'properties', signature: 'readonly fetchpriority?: string' },
        { name: 'imagesrcset', group: 'properties', signature: 'readonly imagesrcset?: string' },
        { name: 'imagesizes', group: 'properties', signature: 'readonly imagesizes?: string' },
        { name: 'integrity', group: 'properties', signature: 'readonly integrity?: string' },
        { name: 'referrerpolicy', group: 'properties', signature: 'readonly referrerpolicy?: string' },
        { name: 'title', group: 'properties', signature: 'readonly title?: string' }
      ]
    },
    {
      name: 'HeadMeta',
      kind: 'type',
      signature: [
        'type HeadMeta = {',
        '  readonly name?: string;',
        '  readonly property?: string;',
        '  readonly content: string;',
        '};'
      ].join('\n'),
      members: [
        { name: 'name', group: 'properties', signature: 'readonly name?: string' },
        { name: 'property', group: 'properties', signature: 'readonly property?: string' },
        { name: 'content', group: 'properties', signature: 'readonly content: string' }
      ]
    },
    {
      name: 'notFound',
      kind: 'function',
      signature: 'function notFound(message?: string): NotFoundError',
      members: [
        {
          name: 'message',
          group: 'parameters',
          signature: 'message?: string'
        }
      ],
      usage: [
        { key: 'throwing', snippets: [ERROR_PAGES] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'isNotFound',
      kind: 'function',
      signature: 'function isNotFound(error: unknown): error is NotFoundError',
      members: [
        {
          name: 'error',
          group: 'parameters',
          signature: 'error: unknown'
        }
      ],
      usage: [
        { key: 'telling', snippets: [ERROR_PAGE] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'NotFoundError',
      kind: 'class',
      signature: 'class NotFoundError extends Error {\n  readonly name: \'NotFoundError\';\n}',
      members: [
        {
          name: 'name',
          group: 'properties',
          signature: 'readonly name: \'NotFoundError\''
        }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'QueryHandling',
      kind: 'type',
      signature: 'type QueryHandling = \'replace\' | \'merge\' | \'preserve\';',
      usage: [
        { key: 'examples', snippets: [QUERY_HANDLING] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'canGoBack',
      kind: 'function',
      signature: 'function canGoBack(router: Router): boolean',
      members: [
        { name: 'router', group: 'parameters', signature: 'router: Router' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'back',
      kind: 'function',
      signature: 'function back<const Target extends ProposedTarget>(router: Router, fallback?: RouteTarget<Target>): boolean',
      members: [
        { name: 'router', group: 'parameters', signature: 'router: Router' },
        { name: 'fallback', group: 'parameters', signature: 'fallback: RouteTarget<Target> = \'/\'' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'matchedRoutes',
      kind: 'function',
      signature: 'function matchedRoutes(router: Router): readonly MatchedRoute[]',
      members: [
        { name: 'router', group: 'parameters', signature: 'router: Router' }
      ],
      usage: [
        { key: 'breadcrumb', snippets: [BREADCRUMB] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'MatchedRoute',
      kind: 'type',
      signature: [
        'type MatchedRoute = {',
        '  readonly route: Route;',
        '  readonly path: string;',
        '  readonly params: Readonly<Record<string, string>>;',
        '  readonly preloaded: Readonly<Record<string, unknown>>;',
        '  readonly title: string | undefined;',
        '};'
      ].join('\n'),
      members: [
        { name: 'route', group: 'properties', signature: 'readonly route: Route' },
        { name: 'path', group: 'properties', signature: 'readonly path: string' },
        { name: 'params', group: 'properties', signature: 'readonly params: Readonly<Record<string, string>>' },
        { name: 'preloaded', group: 'properties', signature: 'readonly preloaded: Readonly<Record<string, unknown>>' },
        { name: 'title', group: 'properties', signature: 'readonly title: string | undefined' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'prefetch',
      kind: 'function',
      signature: 'function prefetch<const Target extends ProposedTarget>(router: Router, target: RouteTarget<Target> | URL, options?: PrefetchOptions): Promise<void>',
      members: [
        { name: 'router', group: 'parameters', signature: 'router: Router' },
        { name: 'target', group: 'parameters', signature: 'target: RouteTarget<Target> | URL' },
        { name: 'options', group: 'parameters', signature: 'options?: PrefetchOptions' }
      ],
      usage: [
        { key: 'likely', snippets: [PREFETCH] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'PrefetchOptions',
      kind: 'type',
      signature: [
        'type PrefetchOptions = {',
        '  readonly preloads?: boolean;',
        '};'
      ].join('\n'),
      members: [
        { name: 'preloads', group: 'properties', signature: 'readonly preloads?: boolean' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'queryParam',
      kind: 'function',
      signature: [
        'function queryParam(router: Router, name: string): QueryParam<string | undefined>',
        'function queryParam<Value>(router: Router, name: string, options: QueryParamOptions<Value>): QueryParam<Value>'
      ].join('\n'),
      members: [
        { name: 'router', group: 'parameters', signature: 'router: Router' },
        { name: 'name', group: 'parameters', signature: 'name: string' },
        { name: 'options', group: 'parameters', signature: 'options?: QueryParamOptions<Value>' }
      ],
      usage: [
        { key: 'filters', snippets: [QUERY_PARAM] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'QueryParam',
      kind: 'type',
      signature: [
        'type QueryParam<Value> = {',
        '  (): Value;',
        '  set(value: Value | null | undefined): Promise<NavigationOutcome>;',
        '  update(change: (value: Value) => Value | null | undefined): Promise<NavigationOutcome>;',
        '};'
      ].join('\n'),
      members: [
        { name: 'set', group: 'methods', signature: 'set(value: Value | null | undefined): Promise<NavigationOutcome>' },
        { name: 'update', group: 'methods', signature: 'update(change: (value: Value) => Value | null | undefined): Promise<NavigationOutcome>' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'QueryParamOptions',
      kind: 'type',
      signature: [
        'type QueryParamOptions<Value> = {',
        '  readonly parse?: (value: string) => Value;',
        '  readonly serialize?: (value: Value) => string;',
        '  readonly default?: Value;',
        '  readonly history?: \'replace\' | \'push\';',
        '  readonly scroll?: \'auto\' | \'preserve\';',
        '};'
      ].join('\n'),
      members: [
        { name: 'parse', group: 'properties', signature: 'readonly parse?: (value: string) => Value' },
        { name: 'serialize', group: 'properties', signature: 'readonly serialize?: (value: Value) => string' },
        { name: 'default', group: 'properties', signature: 'readonly default?: Value' },
        { name: 'history', group: 'properties', signature: 'readonly history?: \'replace\' | \'push\'' },
        { name: 'scroll', group: 'properties', signature: 'readonly scroll?: \'auto\' | \'preserve\'' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'QueryInput',
      kind: 'type',
      signature: 'type QueryInput = Readonly<Record<string, QueryValue | readonly QueryValue[] | null | undefined>>;'
    },
    {
      name: 'QueryValue',
      kind: 'type',
      signature: 'type QueryValue = string | number | boolean;'
    },
    {
      name: 'Getter',
      kind: 'type',
      signature: 'type Getter<Value> = () => Value;'
    }
  ]
};
