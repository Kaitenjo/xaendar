import type { Messages } from '../i18n/messages';

/**
 * The path of a page listed in the navigation, e.g. `signals/computed`: the key of its title
 * in the `nav.pages` texts.
 */
export type PagePath = keyof Messages['nav']['pages'];

/**
 * A page of the documentation.
 */
export type DocsPage = {
  /**
   * The path of the page, `''` for the home page.
   */
  readonly path: PagePath | '';
  /**
   * Extra words the page is found by when searching.
   */
  readonly keywords?: string;
};

/**
 * An entry of a navigation section: a link to a page, or a collapsible group of pages.
 */
export type NavItem = {
  /**
   * The page the entry links to; the entry is labelled with its title.
   */
  readonly page: DocsPage;
  /**
   * Missing for links.
   */
  readonly group?: undefined;
  /**
   * Missing for links.
   */
  readonly pages?: undefined;
} | {
  /**
   * The key of the label of the group in the `nav.groups` texts.
   */
  readonly group: keyof Messages['nav']['groups'];
  /**
   * The pages of the group.
   */
  readonly pages: readonly DocsPage[];
  /**
   * Missing for groups.
   */
  readonly page?: undefined;
};

/**
 * A group entry of a navigation section.
 */
export type NavGroup = Extract<NavItem, { readonly pages: readonly DocsPage[] }>;

/**
 * A titled section of the navigation.
 */
export type NavSection = {
  /**
   * The key of the title of the section in the `nav.sections` texts.
   */
  readonly key: keyof Messages['nav']['sections'];
  /**
   * The icon of the section: the path of an SVG of the public folder, used as a mask, so it is drawn in the color
   * of the text.
   */
  readonly iconUrl: string;
  /**
   * The entries of the section, in order.
   */
  readonly items: readonly NavItem[];
};

/**
 * Creates a page.
 *
 * @param path - The path of the page.
 * @param keywords - Extra words the page is found by when searching.
 * @returns The page.
 */
function page(path: PagePath | '', keywords?: string): DocsPage {
  return { path, keywords };
}

/**
 * Creates a link entry.
 *
 * @param target - The page the entry links to.
 * @returns The entry, labelled with the title of the page.
 */
function link(target: DocsPage): NavItem {
  return { page: target };
}

/**
 * Creates a group entry.
 *
 * @param key - The key of the label of the group.
 * @param pages - The pages of the group.
 * @returns The entry.
 */
function group(key: keyof Messages['nav']['groups'], pages: readonly DocsPage[]): NavItem {
  return { group: key, pages };
}

/**
 * Reads the title of a page.
 *
 * @param target - The page.
 * @param messages - The texts of the language to read it in.
 * @returns The title, shown in the navigation, in the pager and in search results.
 */
export function pageTitle(target: DocsPage, messages: Messages): string {
  return target.path ? messages.nav.pages[target.path] : messages.nav.home;
}

/**
 * Reads the label of a navigation entry.
 *
 * @param item - The entry.
 * @param messages - The texts of the language to read it in.
 * @returns The title of the page of a link, or the label of a group.
 */
export function itemTitle(item: NavItem, messages: Messages): string {
  return item.page ? pageTitle(item.page, messages) : messages.nav.groups[item.group];
}

/**
 * The home page, reached from the logo: it is not listed in the navigation.
 */
export const HOME_PAGE = page('');

/**
 * The path of the API reference. The pages of its symbols are below it, as in `reference/api/core/WebComponent`:
 * they are not listed in the navigation, and belong to the reference.
 */
export const API_REFERENCE_PATH: PagePath = 'reference/api';

/**
 * The navigation of the documentation, modeled on the one of angular.dev.
 */
export const NAV: readonly NavSection[] = [
  {
    key: 'introduction',
    iconUrl: 'document.svg',
    items: [
      link(page('overview', 'introduction granular reactivity virtual dom')),
      link(page('installation', 'setup install loadSignals tsconfig babel decorators vite')),
      group('essentials', [
        page('essentials/components', 'WebComponent CustomElement'),
        page('essentials/signals', 'signal computed effect'),
        page('essentials/templates', 'interpolation binding events if for'),
        page('essentials/next-steps')
      ]),
      link(page('tutorial', 'tutorial todo list step'))
    ]
  },
  {
    key: 'inDepthGuides',
    iconUrl: 'guides.svg',
    items: [
      group('signals', [
        page('signals/overview', 'signal set update get equals'),
        page('signals/computed', 'computed derived lazy cache diamond circular'),
        page('signals/effects', 'effect batching microtask dispose onCleanup onBeforeRun onAfterRun'),
        page('signals/untracked', 'untracked'),
        page('signals/options', 'equals watched unwatched frozen'),
        page('signals/advanced', 'watcher introspect subtle tc39 devMode'),
        page('signals/shared-state', 'store service module singleton dependency injection'),
        page('signals/utilities', 'watch until wait promise firstValueFrom debounced throttled debounce throttle fromEvent fromObservable rxjs observable fromAsyncIterable stream fromExternal store linkedSignal toSignal'),
        page('signals/standalone', 'reactivity package without components framework vanilla custom element node')
      ]),
      group('components', [
        page('components/anatomy', 'WebComponent CustomElement templateUrl styleUrl extends customElementOf built-in'),
        page('components/registration', 'selector customElements define import order'),
        page('components/styling', 'css shadow dom host slotted part custom properties'),
        page('components/inputs', 'Property input alias transform required InputSignal'),
        page('components/outputs', 'Event output dispatch emit CustomEvent detail bubbles composed'),
        page('components/two-way-binding', 'Model ModelSignal model two-way binding bind input output signal'),
        page('components/host-bindings', 'HostAttribute HostListener host attribute class listener HostBinding window document role aria keydown shortcut'),
        page('components/lifecycle', 'onInit afterRender onDestroy connectedCallback'),
        page('components/content-projection', 'slot ng-content fallback named'),
        page('components/queries', 'Query viewChild querySelector'),
        page('components/content-queries', 'Query.content contentChild contentChildren descendants'),
        page('components/dom-apis', 'afterRender canvas focus ResizeObserver'),
        page('components/dynamic-creation', 'createComponent imperative dynamic create destroy ComponentRef'),
        page('components/inheritance', 'extends base class subclass'),
        page('components/scoped-elements', 'createScope scope scoped registry CustomElementRegistry conflict collision version selector'),
        page('components/security', 'security sanitize sanitizer xss csp content security policy nonce trusted types trustUrl trustResourceUrl trustedOrigins rejectUnsafeBindings')
      ]),
      group('templates', [
        page('templates/overview', 'whitespace self-closing comments special characters escape'),
        page('templates/text-interpolation', 'interpolation braces'),
        page('templates/binding', 'binding attribute property class style'),
        page('templates/events', 'event click $event handler keydown keyup key enter escape modifier shortcut'),
        page('templates/if', 'if else conditional'),
        page('templates/for', 'for track $index $first $last $even $odd $count empty iterable map set loop'),
        page('templates/switch', 'switch case default'),
        page('templates/imports', 'import'),
        page('templates/let', 'let variable alias getter computed derived value'),
        page('templates/try', 'try catch error exception fallback broken'),
        page('templates/defer', 'defer lazy deferred placeholder loading error trigger idle visible interaction when chunk code splitting'),
        page('templates/await', 'await resource loading error async data http fetch'),
        page('templates/element-refs', 'element ref reference ref # element focus dialog'),
        page('templates/conditional-bindings', 'conditional binding attribute if switch tag'),
        page('templates/reusable-templates', 'template render reusable fragment parameters optional default recursion tree ng-template outlet'),
        page('templates/expressions', 'expression allowed forbidden globals'),
        page('templates/svg-mathml', 'svg mathml namespace chart'),
        page('templates/accessibility', 'accessibility a11y aria role alt label keyboard screen reader tabindex warning')
      ]),
      group('directives', [
        page('directives/overview', 'Directive selector registry'),
        page('directives/custom', 'CustomDirective attribute directive @@'),
        page('directives/structural', 'StructuralDirective shouldRender async *'),
        page('directives/conditional', 'conditional directive if switch'),
        page('directives/animations', 'animation animate enter leave transition keyframes onLeave fade inert reduced motion move flip slide rows view transition shared element sharedElement'),
        page('directives/class', 'class ClassDirective ngClass classes object list set toggle'),
        page('directives/style', 'style StyleDirective ngStyle styles object unit custom property'),
        page('directives/inner-html', 'innerHTML InnerHtmlDirective html markdown sanitize sanitizeHtml trustHtml trusted types csp'),
        page('directives/component-outlet', 'componentOutlet ComponentOutlet ngComponentOutlet dynamic create component class outlet host target createComponent keepAlive tabs'),
        page('directives/portal', 'portal PortalDirective teleport createPortal overlay popover dialog openDialog confirm modal service showModal top layer anchor positioning modal tooltip dropdown body'),
        page('directives/virtual-rows', 'virtualRows VirtualRowsDirective virtual scroll scrolling virtualizer windowing long list thousands rows table infinite scrollTo measure overscan cdkVirtualFor content-visibility'),
        page('directives/focus', 'focus keyboard accessibility a11y rovingFocus RovingFocusDirective roving tabindex arrow keys typeahead TypeaheadDirective type first letter search tabs menu listbox toolbar focusTrap FocusTrapDirective trap dialog modal drawer cdkTrapFocus FocusKeyManager')
      ]),
      group('dependencyInjection', [
        page('dependency-injection/overview', 'dependency injection di Provide ProvideIn provideRoot root injector lookup service server test resetRoot disposeProviders dispose memory'),
        page('dependency-injection/providers', 'provider value class factory existing alias useValue useClass useFactory useExisting owner'),
        page('dependency-injection/tokens', 'DIToken token abstract class interface multi multiple merge InjectionToken'),
        page('dependency-injection/injecting', 'Inject inject this optional self skipSelf merge InjectOptions accessor directive'),
        page('dependency-injection/initializers', 'provideInitializer initializer APP_INITIALIZER async provideRootInitializer waitForInitializers render delay ready')
      ]),
      group('patterns', [
        page('patterns/forms', 'form input checkbox select validation two-way formHarness formFieldHarness'),
        page('patterns/async-data', 'fetch loading error abort race resource Resource ResourceStatus loader params abortSignal reload reloading resolved local optimistic defaultValue owner key server ssr http @xaendar/http httpRequest HttpClient HttpError pathSegment interceptor interceptors withInterceptors provideHttp withServerOrigin withForwardedCookies withSharedRequests shared duplicate cookies api'),
        page('patterns/router', 'router @xaendar/router Router routes defineRoutes provideRouter outlet xd-router-outlet RouterOutlet navigate href isActive routerLink @@routerLink routerLinkActive @xaendar/router-directives RouterLinkDirective activeClass params query hash data navigation api history pushState popstate lazy nested layout link active aria-current guard guards canMatch canActivate canDeactivate redirect redirectTo RedirectCommand GuardContext withGuards blocked redirected preload preloaded Preload withPreloads resolve resolver navigating progress PendingNavigation errorComponent error page notFound isNotFound 404 scroll fragment anchor focus announce live region screen reader title document.title meta RouteMeta view transition viewTransitions startViewTransition typed routes Register No route matches completion checkRoutes routerExtension @xaendar/router/compiler keepAlive withKeepAlive dropKeptPages cache'),
        page('patterns/theming', 'theme dark light system css variables color-scheme light-dark prefers-color-scheme design tokens flash cookie toggle'),
        page('patterns/lists', 'table crud add remove')
      ])
    ]
  },
  {
    key: 'developerTools',
    iconUrl: 'developer-tools.svg',
    items: [
      link(page('tools/cli', 'xd new start build generate update upgrade version npx')),
      link(page('tools/build', 'vite plugin xaendarPlugin babel hmr')),
      link(page('tools/testing', 'test tests spec specs vitest happy-dom xd test createFixture fixture ComponentFixture whenStable destroyFixtures mock fake double provideRoot resetRoot interceptor httpRequest defer getDeferBlocks setDeferBlockBehavior startRouter guardContext preloadParent checkRoutes checkLinks installFakeNavigation FakeNavigation browser chromium playwright userEvent e2e end-to-end keyboard press tab focus blur activeElement typeText clearText selectOption setChecked keydown input formHarness formFieldHarness')),
      link(page('tools/devtools', 'devtools inspector inspect panel browser extension chrome firefox component tree signals effects updates profiler performance render times providers hydration mismatch $xd Alt+Shift+X')),
      link(page('tools/design-tokens', 'design tokens designTokens @xaendar/design-tokens tokens xaendar.json css custom properties variables var light-dark theme library tokens.css misspelled vue svelte vite plugin')),
      link(page('tools/pwa', 'pwa progressive web app offline installable install service worker service-worker manifest webmanifest precache cache update new version updateAvailable registerServiceWorker xd add pwa push notification @xaendar/pwa home screen')),
      link(page('tools/storybook', 'storybook story stories catalogue component states isolation controls actions args argTypes autodocs docs play decorators xd add storybook @xaendar/storybook')),
      link(page('tools/eslint', 'eslint lint linter rules plugin @xaendar/eslint-plugin typescript-eslint recommended no-signal-mutation no-read-after-await no-write-in-computed no-self-write no-nested-effect nested effect require-owner no-read-at-creation no-uncalled-signal require-untracked no-unsafe-html no-unsafe-url trustUrl trustResourceUrl')),
      group('ssr', [
        page('tools/ssr/overview', 'server side rendering ssr declarative shadow dom renderToString loadServerDom entry-server node'),
        page('tools/ssr/transfer-state', 'transfer state getTransferState data-xd-state data-xd-inputs inputs json resource key xaendar.resource httpRequest http'),
        page('tools/ssr/streaming', 'streaming renderToStream stream resource shell out of order chunk part suspense ttfb proxy buffering crawler async request'),
        page('tools/ssr/hydration', 'hydration adopt mismatch warning event contract replay content security policy nonce'),
        page('tools/ssr/progressive-hydration', 'hydrate trigger idle visible interaction never when lazy deferred islands'),
        page('tools/ssr/client-only', 'client placeholder render false browser only window'),
        page('tools/ssr/static-components', 'static staticComponents bundle multi page static-report islands'),
        page('tools/ssr/deployment', 'build production prerender static site generation serve vite dev server')
      ]),
      link(page('tools/internationalization', 'i18n internationalization localization translation translate locale locales language languages message messages msg plural select @plural @select i18n.title xaendar.json sourceLocale missing extract-i18n import-i18n xliff catalog catalogs icu --locale preview Accept-Language negotiateLocale setLocale lang dir formatNumber formatDate formatCurrency formatList pluralCategory hreflang')),
      link(page('tools/integrations', 'angular react vue svelte lit solid fast preact qwik stencil next nuxt interop custom elements host wrappers wrapper ngModel formControl ControlValueAccessor v-model custom-elements.json manifest storybook')),
      link(page('tools/language-service', 'vscode extension editor neovim vim helix lsp xd language-server language server diagnostics completion routerLink router')),
      link(page('tools/compiler-extensions', 'compiler extension extensions defineExtension CompilerExtension EXTENSION_API_VERSION apiVersion compilerExtension compilerExtensions xaendar.json package.json lexer parser typeCheck clientGenerator serverGenerator walk usage runtimeImports editor keywords hover definition semanticTokens layout semantic tokens element names attributes content getElementData directives checkModule checkModuleImports signalModules signals replacesTypeErrors getValueNode ExtensionProject compileWith checkWith checkModuleWith fakeExtension @xaendar/compiler/extension @xaendar/compiler/testing block keyword syntax custom attribute plugin reload'))
    ]
  },
  {
    key: 'reference',
    iconUrl: 'reference.svg',
    items: [
      link(page(API_REFERENCE_PATH, 'api exports symbols packages')),
      link(page('reference/template-syntax', 'cheat sheet syntax')),
      link(page('reference/errors', 'error message lexer parser type checker runtime')),
      link(page('reference/framework-comparison', 'performance benchmark measurement methodology memory heap startup bundle size angular fast lit react stencil svelte vue table filters')),
      link(page('reference/security', 'security manifesto attacks vulnerability vulnerabilities xss csrf injection redirect dos audit suite SECURITY.md')),
      link(page('reference/changelog', 'changelog release version changes fixes features breaking')),
      link(page('reference/coming-from-angular', 'angular migration comparison'))
    ]
  }
];

/**
 * Every page listed in the navigation, in reading order.
 */
export const PAGES: readonly DocsPage[] = NAV.flatMap(section => section.items.flatMap(item => item.page ? [item.page] : item.pages ?? []));

/**
 * Finds a page by its path.
 *
 * @param path - The path of the page.
 * @returns The page, the home page for `''`, or `undefined` if no page has that path.
 */
export function findPage(path: string): DocsPage | undefined {
  return path === '' ? HOME_PAGE : PAGES.find(candidate => candidate.path === path);
}

/**
 * Tells whether a path is the page of a symbol of the API reference.
 *
 * @param path - The path of a page.
 * @returns `true` for the paths below {@link API_REFERENCE_PATH}.
 */
export function isApiSymbolPath(path: string): boolean {
  return path.startsWith(`${API_REFERENCE_PATH}/`);
}

/**
 * Finds the path of the navigation entry of a page: the pages of the symbols belong to the API reference.
 *
 * @param path - The path of the page.
 * @returns The path of the entry, the path itself for the pages listed in the navigation.
 */
export function navPathOf(path: string): string {
  return isApiSymbolPath(path) ? API_REFERENCE_PATH : path;
}

/**
 * Finds the pages before and after a page, in reading order.
 *
 * @param path - The path of the page.
 * @returns The previous and the next page, `undefined` at the edges or for unknown pages.
 */
export function findNeighbours(path: string): { previous: DocsPage | undefined; next: DocsPage | undefined } {
  if (path === '') {
    return { previous: undefined, next: PAGES[0] };
  }

  const index = PAGES.findIndex(candidate => candidate.path === path);
  if (index < 0) {
    return { previous: undefined, next: undefined };
  }

  return { previous: index === 0 ? HOME_PAGE : PAGES[index - 1], next: PAGES[index + 1] };
}

/**
 * Searches the pages whose title, path or keywords contain every word of a query.
 *
 * @param query - The words to search, in any order.
 * @param messages - The texts of the language the titles are searched in; title matches rank first.
 * @param limit - The maximum number of results.
 * @returns The matching pages, best matches first.
 */
export function searchPages(query: string, messages: Messages, limit = 8): DocsPage[] {
  const words = query.toLowerCase().split(/\s+/).filter(word => word.length > 0);
  if (!words.length) {
    return [];
  }

  const scored = PAGES.map(candidate => {
    const title = pageTitle(candidate, messages).toLowerCase();
    const haystack = `${title} ${candidate.path} ${candidate.keywords ?? ''}`.toLowerCase();
    if (!words.every(word => haystack.includes(word))) {
      return { candidate, score: -1 };
    }

    return { candidate, score: words.filter(word => title.includes(word)).length * 2 + (title.startsWith(words[0]!) ? 1 : 0) };
  });

  return scored.filter(({ score }) => score >= 0).sort((left, right) => right.score - left.score).slice(0, limit).map(({ candidate }) => candidate);
}
