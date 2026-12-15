import type { ApiPackage } from '../api.data';
import { ADMIN_LAYOUT, APP_SHELL, MAIN, NAVIGATE, PLAIN_ELEMENT, QUERY_HANDLING, ROUTES_TABLE, ROUTES_TOKEN, USER_PAGE } from './router.snippets';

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
        '  constructor();',
        '  start(): Promise<void> | undefined;',
        '  navigate(target: string, options?: NavigateOptions): Promise<NavigationOutcome>;',
        '  href(target: string, options?: HrefOptions): string;',
        '  isActive(target: string, options?: { readonly exact?: boolean }): boolean;',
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
          name: 'start',
          group: 'methods',
          signature: 'start(): Promise<void> | undefined'
        },
        {
          name: 'navigate',
          group: 'methods',
          signature: 'navigate(target: string, options?: NavigateOptions): Promise<NavigationOutcome>',
          snippets: [NAVIGATE]
        },
        {
          name: 'href',
          group: 'methods',
          signature: 'href(target: string, options?: HrefOptions): string'
        },
        {
          name: 'isActive',
          group: 'methods',
          signature: 'isActive(target: string, options?: { readonly exact?: boolean }): boolean'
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
        { key: 'kept' },
        { key: 'withoutCore', snippets: [PLAIN_ELEMENT] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'provideRouter',
      kind: 'function',
      signature: 'function provideRouter(routes: readonly Route[]): readonly [ValueProvider<readonly Route[]>, typeof Router, InitializerProvider]',
      members: [
        {
          name: 'routes',
          group: 'parameters',
          signature: 'routes: readonly Route[]'
        }
      ],
      usage: [
        { key: 'startup', snippets: [MAIN] },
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
      name: 'Route',
      kind: 'type',
      signature: 'type Route = {\n  readonly path: string;\n  readonly component?: CustomElementConstructor;\n  readonly load?: () => Promise<CustomElementConstructor>;\n  readonly children?: readonly Route[];\n};',
      members: [
        {
          name: 'path',
          group: 'properties',
          signature: 'readonly path: string'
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
        }
      ],
      usage: [
        { key: 'matching', snippets: [ROUTES_TABLE] },
        { key: 'layouts', snippets: ['api/router/admin-layout.xd.component.html', ADMIN_LAYOUT] }
      ],
      guides: ['patterns/router']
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
      signature: 'type NavigateOptions = HrefOptions & {\n  readonly data?: unknown;\n  readonly replace?: boolean;\n  readonly force?: boolean;\n};',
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
      signature: 'type NavigationOutcome = \'done\' | \'same-url\' | \'cancelled\';',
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
