import type { ApiPackage } from '../api.data';
import { CHECKED_ROUTES_SPEC, GUARD_SPEC, HARNESS_SPEC, ROUTED_SPEC } from './router-testing.snippets';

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
      guides: ['patterns/router', 'tools/testing']
    },
    {
      name: 'FakeNavigation',
      kind: 'class',
      signature: 'class FakeNavigation extends EventTarget {\n  history: FakeHistoryEntry[];\n  index: number;\n  intercepted: FakeInterceptOptions | undefined;\n  scrolls: string[];\n  transition: Pick<NavigationTransition, \'navigationType\' | \'from\'> | null;\n  constructor(url: string, state?: unknown);\n  get currentEntry(): NavigationHistoryEntry;\n  get canGoBack(): boolean;\n  entries(): NavigationHistoryEntry[];\n  back(): NavigationResult;\n  navigate(url: string, options?: NavigationNavigateOptions): NavigationResult;\n  updateCurrentEntry(options: NavigationUpdateCurrentEntryOptions): void;\n  reload(options?: NavigationReloadOptions): NavigationResult;\n  traverse(index: number, cancelable?: boolean): NavigationResult;\n  traverseTo(key: string, options?: NavigationOptions): NavigationResult;\n  dispatch(url: string, init: FakeNavigateInit): NavigationResult;\n}',
      members: [
        { name: 'history', group: 'properties', signature: 'history: FakeHistoryEntry[]' },
        { name: 'index', group: 'properties', signature: 'index: number' },
        { name: 'intercepted', group: 'properties', signature: 'intercepted: FakeInterceptOptions | undefined' },
        { name: 'scrolls', group: 'properties', signature: 'scrolls: string[]' },
        { name: 'transition', group: 'properties', signature: 'transition: Pick<NavigationTransition, \'navigationType\' | \'from\'> | null' },
        { name: 'currentEntry', group: 'properties', signature: 'get currentEntry(): NavigationHistoryEntry' },
        { name: 'canGoBack', group: 'properties', signature: 'get canGoBack(): boolean' },
        { name: 'entries', group: 'methods', signature: 'entries(): NavigationHistoryEntry[]' },
        { name: 'back', group: 'methods', signature: 'back(): NavigationResult' },
        { name: 'navigate', group: 'methods', signature: 'navigate(url: string, options?: NavigationNavigateOptions): NavigationResult' },
        { name: 'updateCurrentEntry', group: 'methods', signature: 'updateCurrentEntry(options: NavigationUpdateCurrentEntryOptions): void' },
        { name: 'reload', group: 'methods', signature: 'reload(options?: NavigationReloadOptions): NavigationResult' },
        { name: 'traverse', group: 'methods', signature: 'traverse(index: number, cancelable?: boolean): NavigationResult' },
        { name: 'traverseTo', group: 'methods', signature: 'traverseTo(key: string, options?: NavigationOptions): NavigationResult' },
        { name: 'dispatch', group: 'methods', signature: 'dispatch(url: string, init: FakeNavigateInit): NavigationResult' }
      ],
      guides: ['patterns/router', 'tools/testing']
    },
    {
      name: 'startRouter',
      kind: 'function',
      signature: 'function startRouter(routes: readonly Route[], options?: RouterHarnessOptions): Promise<RouterHarness>',
      members: [
        { name: 'routes', group: 'parameters', signature: 'routes: readonly Route[]' },
        { name: 'options', group: 'parameters', signature: 'options: RouterHarnessOptions = {}' }
      ],
      usage: [
        { key: 'spec', snippets: [HARNESS_SPEC] }
      ],
      guides: ['patterns/router', 'tools/testing']
    },
    {
      name: 'RouterHarnessOptions',
      kind: 'type',
      signature: 'type RouterHarnessOptions = {\n  readonly url?: string;\n  readonly base?: string;\n  readonly state?: unknown;\n  readonly features?: readonly RouterFeature[];\n  readonly providers?: readonly unknown[];\n};',
      members: [
        { name: 'url', group: 'properties', signature: 'readonly url?: string' },
        { name: 'base', group: 'properties', signature: 'readonly base?: string' },
        { name: 'state', group: 'properties', signature: 'readonly state?: unknown' },
        { name: 'features', group: 'properties', signature: 'readonly features?: readonly RouterFeature[]' },
        { name: 'providers', group: 'properties', signature: 'readonly providers?: readonly unknown[]' }
      ]
    },
    {
      name: 'RouterHarness',
      kind: 'type',
      signature: 'type RouterHarness = Disposable & {\n  readonly router: Router;\n  readonly navigation: FakeNavigation;\n  readonly outlet: RouterOutlet;\n  page<Page extends Element = HTMLElement>(): Page | undefined;\n  navigate<const Target extends ProposedTarget>(target: RouteTarget<Target>, options?: NavigateOptions): Promise<NavigationOutcome>;\n  back(): Promise<void>;\n  settled(): Promise<void>;\n};',
      members: [
        { name: 'router', group: 'properties', signature: 'readonly router: Router' },
        { name: 'navigation', group: 'properties', signature: 'readonly navigation: FakeNavigation' },
        { name: 'outlet', group: 'properties', signature: 'readonly outlet: RouterOutlet' },
        { name: 'page', group: 'methods', signature: 'page<Page extends Element = HTMLElement>(): Page | undefined' },
        { name: 'navigate', group: 'methods', signature: 'navigate<const Target extends ProposedTarget>(target: RouteTarget<Target>, options?: NavigateOptions): Promise<NavigationOutcome>' },
        { name: 'back', group: 'methods', signature: 'back(): Promise<void>' },
        { name: 'settled', group: 'methods', signature: 'settled(): Promise<void>' }
      ]
    },
    {
      name: 'guardContext',
      kind: 'function',
      signature: 'function guardContext(context?: Partial<GuardContext>): GuardContext',
      members: [
        { name: 'context', group: 'parameters', signature: 'context: Partial<GuardContext> = {}' }
      ],
      usage: [
        { key: 'spec', snippets: [GUARD_SPEC] }
      ],
      guides: ['patterns/router', 'tools/testing']
    },
    {
      name: 'preloadParent',
      kind: 'function',
      signature: 'function preloadParent(values?: Readonly<Record<string, unknown>>): () => Promise<Readonly<Record<string, unknown>>>',
      members: [
        { name: 'values', group: 'parameters', signature: 'values: Readonly<Record<string, unknown>> = {}' }
      ],
      guides: ['patterns/router', 'tools/testing']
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
      guides: ['patterns/router', 'tools/testing']
    },
    {
      name: 'RouteProblem',
      kind: 'type',
      signature: 'type RouteProblem = {\n  readonly kind: \'duplicate\' | \'unreachable\' | \'wildcard\' | \'redirect\' | \'repeated\' | \'parameter\';\n  readonly path: string;\n  readonly route: Route;\n  readonly by?: Route;\n  readonly message: string;\n};',
      members: [
        { name: 'kind', group: 'properties', signature: 'readonly kind: \'duplicate\' | \'unreachable\' | \'wildcard\' | \'redirect\' | \'repeated\' | \'parameter\'' },
        { name: 'path', group: 'properties', signature: 'readonly path: string' },
        { name: 'route', group: 'properties', signature: 'readonly route: Route' },
        { name: 'by', group: 'properties', signature: 'readonly by?: Route' },
        { name: 'message', group: 'properties', signature: 'readonly message: string' }
      ]
    },
    {
      name: 'checkLinks',
      kind: 'function',
      signature: 'function checkLinks(routes: readonly Route[], targets: readonly string[], options?: CheckLinksOptions): DeadLink[]',
      members: [
        { name: 'routes', group: 'parameters', signature: 'routes: readonly Route[]' },
        { name: 'targets', group: 'parameters', signature: 'targets: readonly string[]' },
        { name: 'options', group: 'parameters', signature: 'options?: CheckLinksOptions' }
      ],
      guides: ['patterns/router', 'tools/testing']
    },
    {
      name: 'CheckLinksOptions',
      kind: 'type',
      signature: 'type CheckLinksOptions = {\n  readonly serverPaths?: readonly string[];\n};',
      members: [
        { name: 'serverPaths', group: 'properties', signature: 'readonly serverPaths?: readonly string[]' }
      ]
    },
    {
      name: 'DeadLink',
      kind: 'type',
      signature: 'type DeadLink = {\n  readonly kind: \'unmatched\' | \'not-found\' | \'redirect\';\n  readonly target: string;\n  readonly path: string;\n  readonly message: string;\n};',
      members: [
        { name: 'kind', group: 'properties', signature: 'readonly kind: \'unmatched\' | \'not-found\' | \'redirect\'' },
        { name: 'target', group: 'properties', signature: 'readonly target: string' },
        { name: 'path', group: 'properties', signature: 'readonly path: string' },
        { name: 'message', group: 'properties', signature: 'readonly message: string' }
      ]
    },
    {
      name: 'FakeHistoryEntry',
      kind: 'type',
      signature: 'type FakeHistoryEntry = {\n  url: string;\n  state: unknown;\n  key: string;\n  id?: string;\n};'
    },
    {
      name: 'FakeNavigateInit',
      kind: 'type',
      signature: 'type FakeNavigateInit = {\n  navigationType: NavigationType;\n  state?: unknown;\n  info?: unknown;\n  canIntercept?: boolean;\n  downloadRequest?: string | null;\n  formData?: FormData | null;\n  cancelable?: boolean;\n  index?: number;\n  sameDocument?: boolean;\n  sourceElement?: Element | null;\n};'
    },
    {
      name: 'FakeInterceptOptions',
      kind: 'type',
      signature: 'type FakeInterceptOptions = {\n  handler?: () => Promise<void>;\n  focusReset?: string;\n  scroll?: string;\n};'
    }
  ]
};
