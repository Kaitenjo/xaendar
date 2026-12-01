import type { ApiPackage } from '../api.data';
import { CART_BADGE, CART_BADGE_TEMPLATE, CART_SERVICE, DISPOSE, INJECT_OPTIONS, LATE_ANCESTOR, MAIN, PLAIN_ELEMENT, PRODUCT_CARD, PROVIDE_NODE, SHOP_PAGE, SHOP_PAGE_TEMPLATE, TEST_ROOT, TOKENS } from './di.snippets';

/**
 * The symbols of `@xaendar/di`.
 */
export const DI_API: ApiPackage = {
  name: '@xaendar/di',
  symbols: [
    {
      name: 'Providers',
      kind: 'decorator',
      signature: 'function Providers<const Values extends readonly unknown[]>(providers: ProvidersOf<Values>): (target: abstract new (...args: never[]) => Node) => void',
      members: [
        {
          name: 'providers',
          group: 'parameters',
          signature: 'providers: ProvidersOf<Values>'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [SHOP_PAGE, SHOP_PAGE_TEMPLATE] },
        { key: 'element', snippets: [PRODUCT_CARD] },
        { key: 'withoutDecorators', snippets: [PLAIN_ELEMENT] }
      ],
      guides: ['signals/shared-state']
    },
    {
      name: 'Inject',
      kind: 'decorator',
      signature: [
        'function Inject<Value, Class extends Node = Node>(token: Token<Value>, options: OptionalInjectOptions): AccessorDecorator<Class, Value | undefined>',
        'function Inject<Value, Class extends Node = Node>(token: Token<Value>, options?: InjectOptions): AccessorDecorator<Class, Value>'
      ].join('\n'),
      members: [
        {
          name: 'token',
          group: 'parameters',
          signature: 'token: Token<Value>'
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: InjectOptions'
        }
      ],
      usage: [
        { key: 'injecting', snippets: [CART_BADGE, CART_BADGE_TEMPLATE] },
        { key: 'options', snippets: [INJECT_OPTIONS] }
      ],
      guides: ['signals/shared-state']
    },
    {
      name: 'Injectable',
      kind: 'decorator',
      signature: 'function Injectable(options: InjectableOptions): (target: new () => unknown) => void',
      members: [
        {
          name: 'root',
          group: 'options',
          signature: 'root: boolean'
        }
      ],
      usage: [
        { key: 'root', snippets: [CART_SERVICE] }
      ],
      guides: ['signals/shared-state']
    },
    {
      name: 'DIToken',
      kind: 'class',
      signature: 'class DIToken<Value> {\n  constructor(description: string, options?: DITokenOptions<Value>);\n  readonly description: string;\n  readonly factory: ((document: Node) => Value) | undefined;\n  toString(): string;\n}',
      members: [
        {
          name: 'description',
          group: 'properties',
          signature: 'readonly description: string'
        },
        {
          name: 'factory',
          group: 'properties',
          signature: 'readonly factory: ((document: Node) => Value) | undefined'
        },
        {
          name: 'toString',
          group: 'methods',
          signature: 'toString(): string'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [TOKENS] }
      ]
    },
    {
      name: 'inject',
      kind: 'function',
      signature: [
        'function inject<Value>(token: Token<Value>, options: OptionalInjectOptions): Value | undefined',
        'function inject<Value>(token: Token<Value>, options?: InjectOptions): Value',
        'function inject<Value>(node: Node, token: Token<Value>, options: OptionalInjectOptions): Value | undefined',
        'function inject<Value>(node: Node, token: Token<Value>, options?: InjectOptions): Value'
      ].join('\n'),
      members: [
        {
          name: 'node',
          group: 'parameters',
          signature: 'node: Node'
        },
        {
          name: 'token',
          group: 'parameters',
          signature: 'token: Token<Value>'
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: InjectOptions'
        }
      ],
      usage: [
        { key: 'provider', snippets: [CART_SERVICE] },
        { key: 'node', snippets: [PLAIN_ELEMENT] },
        { key: 'lateAncestor', snippets: [LATE_ANCESTOR] }
      ],
      guides: ['signals/shared-state']
    },
    {
      name: 'provide',
      kind: 'function',
      signature: 'function provide<const Values extends readonly unknown[]>(node: Node, providers: ProvidersOf<Values>): void',
      members: [
        {
          name: 'node',
          group: 'parameters',
          signature: 'node: Node'
        },
        {
          name: 'providers',
          group: 'parameters',
          signature: 'providers: ProvidersOf<Values>'
        }
      ],
      usage: [
        { key: 'node', snippets: [PROVIDE_NODE] }
      ]
    },
    {
      name: 'provideRoot',
      kind: 'function',
      signature: 'function provideRoot<const Values extends readonly unknown[]>(providers: ProvidersOf<Values>): void',
      members: [
        {
          name: 'providers',
          group: 'parameters',
          signature: 'providers: ProvidersOf<Values>'
        }
      ],
      usage: [
        { key: 'startup', snippets: [MAIN] },
        { key: 'server' }
      ],
      guides: ['tools/ssr/overview']
    },
    {
      name: 'resetRoot',
      kind: 'function',
      signature: 'function resetRoot(): void',
      usage: [
        { key: 'tests', snippets: [TEST_ROOT] }
      ]
    },
    {
      name: 'disposeProviders',
      kind: 'function',
      signature: 'function disposeProviders(node: Node): void',
      members: [
        {
          name: 'node',
          group: 'parameters',
          signature: 'node: Node'
        }
      ],
      usage: [
        { key: 'disposing', snippets: [DISPOSE] }
      ]
    },
    {
      name: 'Token',
      kind: 'type',
      signature: 'type Token<Value> = DIToken<Value> | (abstract new (...args: never[]) => Value);'
    },
    {
      name: 'Provider',
      kind: 'type',
      signature: 'type Provider<Value = unknown> = (new () => Value) | ValueProvider<Value> | ClassProvider<Value> | FactoryProvider<Value> | ExistingProvider<Value>;'
    },
    {
      name: 'ProvidersOf',
      kind: 'type',
      signature: 'type ProvidersOf<Values extends readonly unknown[]> = { readonly [Index in keyof Values]: Provider<Values[Index]> };'
    },
    {
      name: 'ValueProvider',
      kind: 'type',
      signature: 'type ValueProvider<Value> = {\n  readonly token: Token<Value>;\n  readonly value: NoInfer<Value>;\n};',
      members: [
        {
          name: 'token',
          group: 'properties',
          signature: 'readonly token: Token<Value>'
        },
        {
          name: 'value',
          group: 'properties',
          signature: 'readonly value: NoInfer<Value>'
        }
      ]
    },
    {
      name: 'ClassProvider',
      kind: 'type',
      signature: 'type ClassProvider<Value> = {\n  readonly token: Token<Value>;\n  readonly class: new () => NoInfer<Value>;\n};',
      members: [
        {
          name: 'token',
          group: 'properties',
          signature: 'readonly token: Token<Value>'
        },
        {
          name: 'class',
          group: 'properties',
          signature: 'readonly class: new () => NoInfer<Value>'
        }
      ]
    },
    {
      name: 'FactoryProvider',
      kind: 'type',
      signature: 'type FactoryProvider<Value> = {\n  readonly token: Token<Value>;\n  readonly factory: (owner: Node) => NoInfer<Value>;\n};',
      members: [
        {
          name: 'token',
          group: 'properties',
          signature: 'readonly token: Token<Value>'
        },
        {
          name: 'factory',
          group: 'properties',
          signature: 'readonly factory: (owner: Node) => NoInfer<Value>'
        }
      ]
    },
    {
      name: 'ExistingProvider',
      kind: 'type',
      signature: 'type ExistingProvider<Value> = {\n  readonly token: Token<Value>;\n  readonly existing: Token<NoInfer<Value>>;\n};',
      members: [
        {
          name: 'token',
          group: 'properties',
          signature: 'readonly token: Token<Value>'
        },
        {
          name: 'existing',
          group: 'properties',
          signature: 'readonly existing: Token<NoInfer<Value>>'
        }
      ]
    },
    {
      name: 'InjectOptions',
      kind: 'type',
      signature: 'type InjectOptions = {\n  readonly optional?: boolean;\n  readonly self?: boolean;\n  readonly skipSelf?: boolean;\n};',
      members: [
        {
          name: 'optional',
          group: 'options',
          signature: 'readonly optional?: boolean'
        },
        {
          name: 'self',
          group: 'options',
          signature: 'readonly self?: boolean'
        },
        {
          name: 'skipSelf',
          group: 'options',
          signature: 'readonly skipSelf?: boolean'
        }
      ],
      usage: [
        { key: 'options', snippets: [INJECT_OPTIONS] }
      ]
    },
    {
      name: 'OptionalInjectOptions',
      kind: 'type',
      signature: 'type OptionalInjectOptions = InjectOptions & {\n  readonly optional: true;\n};'
    },
    {
      name: 'DITokenOptions',
      kind: 'type',
      signature: 'type DITokenOptions<Value> = {\n  readonly factory?: (document: Node) => Value;\n};',
      members: [
        {
          name: 'factory',
          group: 'options',
          signature: 'readonly factory?: (document: Node) => Value'
        }
      ]
    },
    {
      name: 'InjectableOptions',
      kind: 'type',
      signature: 'type InjectableOptions = {\n  readonly root: boolean;\n};',
      members: [
        {
          name: 'root',
          group: 'options',
          signature: 'readonly root: boolean'
        }
      ]
    }
  ]
};
