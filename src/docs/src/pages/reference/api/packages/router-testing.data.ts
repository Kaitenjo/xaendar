import type { ApiPackage } from '../api.data';
import { CHECKED_ROUTES_SPEC, ROUTED_SPEC } from './router-testing.snippets';

/**
 * The symbols of `@xaendar/router/testing`.
 */
export const ROUTER_TESTING_API: ApiPackage = {
  name: '@xaendar/router/testing',
  symbols: [
    {
      name: 'installFakeNavigation',
      kind: 'function',
      signature: 'function installFakeNavigation(url?: string, state?: unknown): FakeNavigation & Disposable',
      members: [
        {
          name: 'url',
          group: 'parameters',
          signature: 'url: string = globalThis.location.href'
        },
        {
          name: 'state',
          group: 'parameters',
          signature: 'state?: unknown'
        }
      ],
      usage: [
        { key: 'spec', snippets: [ROUTED_SPEC] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'FakeNavigation',
      kind: 'class',
      signature: 'class FakeNavigation extends EventTarget {\n  history: FakeHistoryEntry[];\n  index: number;\n  intercepted: FakeInterceptOptions | undefined;\n  scrolls: string[];\n  constructor(url: string, state?: unknown);\n  get currentEntry(): NavigationHistoryEntry;\n  get canGoBack(): boolean;\n  entries(): NavigationHistoryEntry[];\n  back(): NavigationResult;\n  navigate(url: string, options?: NavigationNavigateOptions): NavigationResult;\n  reload(options?: NavigationReloadOptions): NavigationResult;\n  traverse(index: number, cancelable?: boolean): NavigationResult;\n  traverseTo(key: string, options?: NavigationOptions): NavigationResult;\n  dispatch(url: string, init: FakeNavigateInit): NavigationResult;\n}',
      members: [
        { name: 'history', group: 'properties', signature: 'history: FakeHistoryEntry[]' },
        { name: 'index', group: 'properties', signature: 'index: number' },
        { name: 'intercepted', group: 'properties', signature: 'intercepted: FakeInterceptOptions | undefined' },
        { name: 'scrolls', group: 'properties', signature: 'scrolls: string[]' },
        { name: 'currentEntry', group: 'properties', signature: 'get currentEntry(): NavigationHistoryEntry' },
        { name: 'canGoBack', group: 'properties', signature: 'get canGoBack(): boolean' },
        { name: 'entries', group: 'methods', signature: 'entries(): NavigationHistoryEntry[]' },
        { name: 'back', group: 'methods', signature: 'back(): NavigationResult' },
        { name: 'navigate', group: 'methods', signature: 'navigate(url: string, options?: NavigationNavigateOptions): NavigationResult' },
        { name: 'reload', group: 'methods', signature: 'reload(options?: NavigationReloadOptions): NavigationResult' },
        { name: 'traverse', group: 'methods', signature: 'traverse(index: number, cancelable?: boolean): NavigationResult' },
        { name: 'traverseTo', group: 'methods', signature: 'traverseTo(key: string, options?: NavigationOptions): NavigationResult' },
        { name: 'dispatch', group: 'methods', signature: 'dispatch(url: string, init: FakeNavigateInit): NavigationResult' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'checkRoutes',
      kind: 'function',
      signature: 'function checkRoutes(routes: readonly Route[]): RouteProblem[]',
      members: [
        { name: 'routes', group: 'parameters', signature: 'routes: readonly Route[]' }
      ],
      usage: [
        { key: 'spec', snippets: [CHECKED_ROUTES_SPEC] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'RouteProblem',
      kind: 'type',
      signature: 'type RouteProblem = {\n  readonly kind: \'duplicate\' | \'unreachable\' | \'wildcard\' | \'redirect\';\n  readonly path: string;\n  readonly route: Route;\n  readonly by?: Route;\n  readonly message: string;\n};',
      members: [
        { name: 'kind', group: 'properties', signature: 'readonly kind: \'duplicate\' | \'unreachable\' | \'wildcard\' | \'redirect\'' },
        { name: 'path', group: 'properties', signature: 'readonly path: string' },
        { name: 'route', group: 'properties', signature: 'readonly route: Route' },
        { name: 'by', group: 'properties', signature: 'readonly by?: Route' },
        { name: 'message', group: 'properties', signature: 'readonly message: string' }
      ]
    },
    {
      name: 'FakeHistoryEntry',
      kind: 'type',
      signature: 'type FakeHistoryEntry = {\n  url: string;\n  state: unknown;\n  key: string;\n};'
    },
    {
      name: 'FakeNavigateInit',
      kind: 'type',
      signature: 'type FakeNavigateInit = {\n  navigationType: NavigationType;\n  state?: unknown;\n  info?: unknown;\n  canIntercept?: boolean;\n  downloadRequest?: string | null;\n  formData?: FormData | null;\n  cancelable?: boolean;\n  index?: number;\n};'
    },
    {
      name: 'FakeInterceptOptions',
      kind: 'type',
      signature: 'type FakeInterceptOptions = {\n  handler?: () => Promise<void>;\n  focusReset?: string;\n  scroll?: string;\n};'
    }
  ]
};
