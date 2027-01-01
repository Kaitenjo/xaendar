import type { ApiPackage } from '../api.data';

/**
 * The symbols of `@xaendar/router-directives`.
 */
export const ROUTER_DIRECTIVES_API: ApiPackage = {
  name: '@xaendar/router-directives',
  symbols: [
    {
      name: 'RouterLinkDirective',
      kind: 'class',
      signature: '@Directive({ selector: \'routerLink\' })\nclass RouterLinkDirective<const To extends string = string> extends CustomDirective<HTMLElement> {\n  accessor to: InputSignal<RouteTarget<To> | null>;\n  accessor query: InputSignal<QueryInput | undefined>;\n  accessor queryHandling: InputSignal<QueryHandling | undefined>;\n  accessor data: InputSignal<unknown>;\n  accessor replace: InputSignal<boolean>;\n  accessor force: InputSignal<boolean>;\n  accessor viewTransition: InputSignal<boolean | undefined>;\n  accessor scroll: InputSignal<\'auto\' | \'preserve\'>;\n  accessor activeClass: InputSignal<string | null>;\n  accessor exact: InputSignal<boolean>;\n  accessor matchQuery: InputSignal<boolean>;\n  accessor ariaCurrent: InputSignal<string | null>;\n  onInit(): void;\n}',
      members: [
        { name: 'to', group: 'properties', signature: '@Property(null) accessor to: InputSignal<RouteTarget<To> | null>' },
        { name: 'query', group: 'properties', signature: '@Property(undefined) accessor query: InputSignal<QueryInput | undefined>' },
        { name: 'queryHandling', group: 'properties', signature: '@Property(undefined) accessor queryHandling: InputSignal<QueryHandling | undefined>' },
        { name: 'data', group: 'properties', signature: '@Property(undefined) accessor data: InputSignal<unknown>' },
        { name: 'replace', group: 'properties', signature: '@Property(false) accessor replace: InputSignal<boolean>' },
        { name: 'force', group: 'properties', signature: '@Property(false) accessor force: InputSignal<boolean>' },
        { name: 'viewTransition', group: 'properties', signature: '@Property(undefined) accessor viewTransition: InputSignal<boolean | undefined>' },
        { name: 'scroll', group: 'properties', signature: '@Property(\'auto\') accessor scroll: InputSignal<\'auto\' | \'preserve\'>' },
        { name: 'activeClass', group: 'properties', signature: '@Property(null) accessor activeClass: InputSignal<string | null>' },
        { name: 'exact', group: 'properties', signature: '@Property(false) accessor exact: InputSignal<boolean>' },
        { name: 'matchQuery', group: 'properties', signature: '@Property(false) accessor matchQuery: InputSignal<boolean>' },
        { name: 'ariaCurrent', group: 'properties', signature: '@Property(\'page\') accessor ariaCurrent: InputSignal<string | null>' },
        { name: 'onInit', group: 'methods', signature: 'onInit(): void' }
      ],
      usage: [
        { key: 'links', snippets: ['api/router-directives/nav.xd.component.html'] },
        { key: 'tabs', snippets: ['api/router-directives/tabs.xd.component.html'] },
        { key: 'options', snippets: ['api/router-directives/options.xd.component.html'] },
        { key: 'elements', snippets: ['api/router-directives/elements.xd.component.html'] },
        { key: 'server' }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'PrefetchDirective',
      kind: 'class',
      signature: '@Directive({ selector: \'prefetch\' })\nclass PrefetchDirective<const To extends string = string> extends CustomDirective<HTMLElement> {\n  accessor on: InputSignal<PrefetchTrigger>;\n  accessor to: InputSignal<RouteTarget<To> | null>;\n  accessor preloads: InputSignal<boolean>;\n}',
      members: [
        { name: 'on', group: 'properties', signature: '@Property(\'hover\') accessor on: InputSignal<PrefetchTrigger>' },
        { name: 'to', group: 'properties', signature: '@Property(null) accessor to: InputSignal<RouteTarget<To> | null>' },
        { name: 'preloads', group: 'properties', signature: '@Property(false) accessor preloads: InputSignal<boolean>' }
      ],
      usage: [
        { key: 'links', snippets: ['api/router-directives/prefetch.xd.component.html'] }
      ],
      guides: ['patterns/router']
    },
    {
      name: 'PrefetchTrigger',
      kind: 'type',
      signature: 'type PrefetchTrigger = \'hover\' | \'visible\';',
      guides: ['patterns/router']
    }
  ]
};
