import type { ApiPackage } from '../api.data';
import { HYDRATION_SPEC, OBSERVED_SPEC, REPORT_SPEC, SERVER_HTML_SPEC, SERVER_SPEC } from './ssr-testing.snippets';

/**
 * The symbols of `@xaendar/ssr/testing`.
 */
export const SSR_TESTING_API: ApiPackage = {
  name: '@xaendar/ssr/testing',
  symbols: [
    {
      name: 'renderFixture',
      kind: 'function',
      signature: 'function renderFixture<Component extends CustomElement, const Values extends readonly unknown[] = []>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions & { readonly contract?: boolean, readonly providers?: InjectorProvidersOf<Values> }): Promise<ServerFixture>',
      members: [
        { name: 'component', group: 'parameters', signature: 'component: Constructor<Component>' },
        { name: 'inputs', group: 'parameters', signature: 'inputs?: RenderInputs<Component>' },
        { name: 'options', group: 'parameters', signature: 'options?: RenderOptions & { readonly contract?: boolean, readonly providers?: InjectorProvidersOf<Values> }' }
      ],
      usage: [
        { key: 'spec', snippets: [SERVER_SPEC] }
      ],
      guides: ['tools/testing', 'tools/ssr/overview']
    },
    {
      name: 'ServerFixture',
      kind: 'type',
      signature: 'type ServerFixture = {\n  readonly html: string;\n  readonly page: RenderedPage;\n  readonly warnings: readonly string[];\n  markup(): string;\n};',
      members: [
        { name: 'html', group: 'properties', signature: 'readonly html: string' },
        { name: 'page', group: 'properties', signature: 'readonly page: RenderedPage' },
        { name: 'warnings', group: 'properties', signature: 'readonly warnings: readonly string[]' },
        { name: 'markup', group: 'methods', signature: 'markup(): string' }
      ],
      guides: ['tools/testing']
    },
    {
      name: 'stripMarkers',
      kind: 'function',
      signature: 'function stripMarkers(html: string): string',
      members: [
        { name: 'html', group: 'parameters', signature: 'html: string' }
      ],
      guides: ['tools/testing']
    },
    {
      name: 'hydrateFixture',
      kind: 'function',
      signature: 'function hydrateFixture<Component extends CustomElement, const Values extends readonly unknown[] = []>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions & { readonly mismatches?: \'throw\' | \'report\', readonly providers?: InjectorProvidersOf<Values> }): Promise<HydrationFixture<Component>>',
      members: [
        { name: 'component', group: 'parameters', signature: 'component: Constructor<Component>' },
        { name: 'inputs', group: 'parameters', signature: 'inputs?: RenderInputs<Component>' },
        { name: 'options', group: 'parameters', signature: 'options?: RenderOptions & { readonly mismatches?: \'throw\' | \'report\', readonly providers?: InjectorProvidersOf<Values> }' }
      ],
      usage: [
        { key: 'spec', snippets: [HYDRATION_SPEC] },
        { key: 'report', snippets: [REPORT_SPEC] }
      ],
      guides: ['tools/testing', 'tools/ssr/hydration']
    },
    {
      name: 'hydrateHtml',
      kind: 'function',
      signature: 'function hydrateHtml<Component extends CustomElement = CustomElement>(html: string, options?: { readonly mismatches?: \'throw\' | \'report\'; readonly target?: Element }): Promise<HydrationFixture<Component>>',
      members: [
        { name: 'html', group: 'parameters', signature: 'html: string' },
        { name: 'mismatches', group: 'options', signature: 'readonly mismatches?: \'throw\' | \'report\'' },
        { name: 'target', group: 'options', signature: 'readonly target?: Element' }
      ],
      usage: [
        { key: 'node', snippets: [SERVER_HTML_SPEC] }
      ],
      guides: ['tools/testing', 'tools/ssr/hydration']
    },
    {
      name: 'HydrationFixture',
      kind: 'type',
      signature: 'type HydrationFixture<Component extends CustomElement> = ComponentFixture<Component> & {\n  readonly serverHtml: string;\n  readonly report: HydrationReport;\n};',
      members: [
        { name: 'serverHtml', group: 'properties', signature: 'readonly serverHtml: string' },
        { name: 'report', group: 'properties', signature: 'readonly report: HydrationReport' }
      ],
      guides: ['tools/testing']
    },
    {
      name: 'HydrationReport',
      kind: 'type',
      signature: 'type HydrationReport = {\n  readonly mismatches: readonly HydrationMismatch[];\n  readonly errors: readonly unknown[];\n};',
      members: [
        { name: 'mismatches', group: 'properties', signature: 'readonly mismatches: readonly HydrationMismatch[]' },
        { name: 'errors', group: 'properties', signature: 'readonly errors: readonly unknown[]' }
      ],
      guides: ['tools/testing', 'tools/ssr/hydration']
    },
    {
      name: 'HydrationMismatch',
      kind: 'type',
      signature: [
        'type HydrationMismatch =',
        '  | { readonly kind: \'warning\'; readonly message: string }',
        '  | { readonly kind: \'text\'; readonly node: CharacterData; readonly server: string; readonly browser: string }',
        '  | { readonly kind: \'attribute\'; readonly element: Element; readonly name: string; readonly server: string | null; readonly browser: string | null }',
        '  | { readonly kind: \'created\' | \'removed\'; readonly node: Node; readonly parent: Node };'
      ].join('\n'),
      members: [
        { name: 'warning', group: 'variants', signature: '{ readonly kind: \'warning\'; readonly message: string }' },
        { name: 'text', group: 'variants', signature: '{ readonly kind: \'text\'; readonly node: CharacterData; readonly server: string; readonly browser: string }' },
        { name: 'attribute', group: 'variants', signature: '{ readonly kind: \'attribute\'; readonly element: Element; readonly name: string; readonly server: string | null; readonly browser: string | null }' },
        { name: 'created', group: 'variants', signature: '{ readonly kind: \'created\' | \'removed\'; readonly node: Node; readonly parent: Node }' }
      ],
      guides: ['tools/ssr/hydration']
    },
    {
      name: 'loadServerHtml',
      kind: 'function',
      signature: 'function loadServerHtml(html: string, target?: ParentNode): Element',
      members: [
        { name: 'html', group: 'parameters', signature: 'html: string' },
        { name: 'target', group: 'parameters', signature: 'target: ParentNode = document.body' }
      ],
      usage: [
        { key: 'byHand', snippets: [OBSERVED_SPEC] }
      ],
      guides: ['tools/testing']
    },
    {
      name: 'observeHydration',
      kind: 'function',
      signature: 'function observeHydration(...roots: Node[]): () => HydrationReport',
      members: [
        { name: 'roots', group: 'parameters', signature: '...roots: Node[]' }
      ],
      usage: [
        { key: 'byHand', snippets: [OBSERVED_SPEC] }
      ],
      guides: ['tools/testing', 'tools/ssr/hydration']
    }
  ]
};
