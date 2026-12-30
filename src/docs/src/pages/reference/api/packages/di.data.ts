import type { ApiPackage } from '../api.data';
import { CART_BADGE, CART_BADGE_TEMPLATE, CART_SERVICE, DISPOSE, ELEMENT_INITIALIZER, INJECT_OPTIONS, INJECTOR_TEST, LATE_ANCESTOR, MAIN, MERGE_ACTIONS, MULTIPLE, OPEN_DIALOG, PLAIN_ELEMENT, PRODUCT_CARD, PRODUCT_ID, ROOT_INITIALIZERS, SHOP_PAGE, SHOP_PAGE_TEMPLATE, TEST_ROOT, TOKENS, WAIT_FOR_INITIALIZERS } from './di.snippets';

/**
 * The symbols of `@xaendar/di`.
 */
export const DI_API: ApiPackage = {
  name: '@xaendar/di',
  symbols: [
    {
      name: 'Provide',
      kind: 'decorator',
      signature: 'function Provide<const Values extends readonly unknown[]>(providers: ProvidersOf<Values>): (target: abstract new (...args: never[]) => HTMLElement) => void',
      members: [
        {
          name: 'providers',
          group: 'parameters',
          signature: 'providers: ProvidersOf<Values>'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [SHOP_PAGE, SHOP_PAGE_TEMPLATE] },
        { key: 'element', snippets: [PRODUCT_ID, PRODUCT_CARD] },
        { key: 'waiting', snippets: [WAIT_FOR_INITIALIZERS] },
        { key: 'withoutDecorators', snippets: [PLAIN_ELEMENT] }
      ],
      guides: ['dependency-injection/overview', 'dependency-injection/providers', 'signals/shared-state']
    },
    {
      name: 'Inject',
      kind: 'decorator',
      signature: [
        'function Inject<Value extends readonly unknown[], Class extends Node = Node>(token: Token<Value>, options: MergeInjectOptions): AccessorDecorator<Class, Value>',
        'function Inject<Value, Class extends Node = Node>(token: Token<Value>, options?: InjectOptions & { readonly merge?: false; readonly optional?: false }): AccessorDecorator<Class, Value>',
        'function Inject<Value, Class extends Node = Node>(token: Token<Value>, options?: OptionalInjectOptions): AccessorDecorator<Class, Value | undefined>'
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
        { key: 'options', snippets: [INJECT_OPTIONS] },
        { key: 'merge', snippets: [MERGE_ACTIONS] }
      ],
      guides: ['dependency-injection/injecting', 'signals/shared-state']
    },
    {
      name: 'ProvideIn',
      kind: 'decorator',
      signature: 'function ProvideIn(scope: \'root\'): (target: new () => unknown) => void',
      members: [
        {
          name: 'scope',
          group: 'parameters',
          signature: 'scope: \'root\''
        }
      ],
      usage: [
        { key: 'root', snippets: [CART_SERVICE] }
      ],
      guides: ['dependency-injection/overview', 'dependency-injection/tokens', 'signals/shared-state']
    },
    {
      name: 'DIToken',
      kind: 'class',
      signature: 'class DIToken<Value, Multi extends boolean = false> {\n  constructor(description: string, ...options: Multi extends true ? [options: DITokenOptions<Value, true>] : [options?: DITokenOptions<Value, false>]);\n  readonly description: string;\n  readonly factory: ((document: Node) => Value) | undefined;\n  readonly multi: Multi;\n  toString(): string;\n}',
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
          name: 'multi',
          group: 'properties',
          signature: 'readonly multi: Multi'
        },
        {
          name: 'toString',
          group: 'methods',
          signature: 'toString(): string'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [TOKENS] },
        { key: 'multiple', snippets: [MULTIPLE] }
      ],
      guides: ['dependency-injection/tokens']
    },
    {
      name: 'inject',
      kind: 'function',
      signature: [
        'function inject<Value extends readonly unknown[]>(token: Token<Value>, options: MergeInjectOptions): Value',
        'function inject<Value>(token: Token<Value>, options?: InjectOptions & { readonly merge?: false; readonly optional?: false }): Value',
        'function inject<Value>(token: Token<Value>, options?: OptionalInjectOptions): Value | undefined',
        'function inject<Value extends readonly unknown[]>(node: Node | Injector, token: Token<Value>, options: MergeInjectOptions): Value',
        'function inject<Value>(node: Node | Injector, token: Token<Value>, options?: InjectOptions & { readonly merge?: false; readonly optional?: false }): Value',
        'function inject<Value>(node: Node | Injector, token: Token<Value>, options?: OptionalInjectOptions): Value | undefined'
      ].join('\n'),
      members: [
        {
          name: 'node',
          group: 'parameters',
          signature: 'node: Node | Injector'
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
      guides: ['dependency-injection/injecting', 'dependency-injection/providers', 'signals/shared-state']
    },
    {
      name: 'provideRoot',
      kind: 'function',
      signature: 'function provideRoot<const Values extends readonly unknown[]>(providers: ProvidersOf<Values, \'root\'>): Promise<void>',
      members: [
        {
          name: 'providers',
          group: 'parameters',
          signature: 'providers: ProvidersOf<Values, \'root\'>'
        }
      ],
      usage: [
        { key: 'startup', snippets: [MAIN] },
        { key: 'server' }
      ],
      guides: ['dependency-injection/overview', 'dependency-injection/initializers', 'tools/ssr/overview']
    },
    {
      name: 'provideInitializer',
      kind: 'function',
      signature: 'function provideInitializer(initializer: (owner: Node) => unknown): InitializerProvider',
      members: [
        {
          name: 'initializer',
          group: 'parameters',
          signature: 'initializer: (owner: Node) => unknown'
        }
      ],
      usage: [
        { key: 'element', snippets: [ELEMENT_INITIALIZER] }
      ],
      guides: ['dependency-injection/initializers']
    },
    {
      name: 'provideRootInitializer',
      kind: 'function',
      signature: 'function provideRootInitializer(initializer: (owner: Node) => unknown): InitializerProvider<\'root\'>',
      members: [
        {
          name: 'initializer',
          group: 'parameters',
          signature: 'initializer: (owner: Node) => unknown'
        }
      ],
      usage: [
        { key: 'root', snippets: [ROOT_INITIALIZERS] }
      ],
      guides: ['dependency-injection/initializers']
    },
    {
      name: 'waitForInitializers',
      kind: 'function',
      signature: 'function waitForInitializers(): InitializerProvider<\'class\'>',
      usage: [
        { key: 'waiting', snippets: [WAIT_FOR_INITIALIZERS] }
      ],
      guides: ['dependency-injection/initializers']
    },
    {
      name: 'resetRoot',
      kind: 'function',
      signature: 'function resetRoot(): void',
      usage: [
        { key: 'tests', snippets: [TEST_ROOT] }
      ],
      guides: ['dependency-injection/overview']
    },
    {
      name: 'disposeProviders',
      kind: 'function',
      signature: 'function disposeProviders(node: Node | Injector): void',
      members: [
        {
          name: 'node',
          group: 'parameters',
          signature: 'node: Node | Injector'
        }
      ],
      usage: [
        { key: 'disposing', snippets: [DISPOSE] }
      ],
      guides: ['dependency-injection/overview']
    },
    {
      name: 'createInjector',
      kind: 'function',
      signature: 'function createInjector<const Values extends readonly unknown[]>(providers: InjectorProvidersOf<Values>, parent: Node | Injector): Injector',
      members: [
        {
          name: 'providers',
          group: 'parameters',
          signature: 'providers: InjectorProvidersOf<Values>'
        },
        {
          name: 'parent',
          group: 'parameters',
          signature: 'parent: Node | Injector'
        }
      ],
      usage: [
        { key: 'dialog', snippets: [OPEN_DIALOG] },
        { key: 'tests', snippets: [INJECTOR_TEST] }
      ],
      guides: ['dependency-injection/providers']
    },
    {
      name: 'provideOn',
      kind: 'function',
      signature: 'function provideOn(node: Node, injector: Injector | null): void',
      members: [
        {
          name: 'node',
          group: 'parameters',
          signature: 'node: Node'
        },
        {
          name: 'injector',
          group: 'parameters',
          signature: 'injector: Injector | null'
        }
      ],
      usage: [
        { key: 'dialog', snippets: [OPEN_DIALOG] },
        { key: 'lookup' }
      ],
      guides: ['dependency-injection/providers']
    },
    {
      name: 'Token',
      kind: 'type',
      signature: 'type Token<Value> = DIToken<Value, boolean> | (abstract new (...args: never[]) => Value);'
    },
    {
      name: 'Provider',
      kind: 'type',
      signature: 'type Provider<Value = unknown> = (new () => Value) | ValueProvider<Value> | ClassProvider<Value> | FactoryProvider<Value> | ExistingProvider<Value>;'
    },
    {
      name: 'ProvidersOf',
      kind: 'type',
      signature: 'type ProvidersOf<Values extends readonly unknown[], Place extends \'class\' | \'root\' = \'class\'> = { readonly [Index in keyof Values]: Provider<Values[Index]> | InitializerProvider<Place> };'
    },
    {
      name: 'InjectorProvidersOf',
      kind: 'type',
      signature: 'type InjectorProvidersOf<Values extends readonly unknown[]> = { readonly [Index in keyof Values]: Provider<Values[Index]> };'
    },
    {
      name: 'Injector',
      kind: 'type',
      signature: 'type Injector = Disposable & { readonly [INJECTOR]: true };',
      usage: [
        { key: 'using', snippets: [INJECTOR_TEST] }
      ],
      guides: ['dependency-injection/providers']
    },
    {
      name: 'InitializerProvider',
      kind: 'type',
      signature: 'type InitializerProvider<Place extends \'class\' | \'root\' = \'class\' | \'root\'> = { readonly initializer: (owner: Node) => unknown };',
      members: [
        {
          name: 'initializer',
          group: 'properties',
          signature: 'readonly initializer: (owner: Node) => unknown'
        }
      ]
    },
    {
      name: 'ValueProvider',
      kind: 'type',
      signature: 'type ValueProvider<Value> =\n  | { readonly token: DIToken<Value, false> | (abstract new (...args: never[]) => Value); readonly multi?: false; readonly value: NoInfer<Value> }\n  | { readonly token: DIToken<Value, true>; readonly multi?: true; readonly value: NoInfer<ItemOf<Value>> }\n  | { readonly token: Token<Value>; readonly multi: true; readonly value: NoInfer<ItemOf<Value>> };',
      members: [
        {
          name: 'token',
          group: 'properties',
          signature: 'readonly token: Token<Value>'
        },
        {
          name: 'value',
          group: 'properties',
          signature: 'readonly value: NoInfer<Value> | NoInfer<ItemOf<Value>>'
        },
        {
          name: 'multi',
          group: 'properties',
          signature: 'readonly multi?: boolean'
        }
      ]
    },
    {
      name: 'ClassProvider',
      kind: 'type',
      signature: 'type ClassProvider<Value> =\n  | { readonly token: DIToken<Value, false> | (abstract new (...args: never[]) => Value); readonly multi?: false; readonly class: new () => NoInfer<Value> }\n  | { readonly token: DIToken<Value, true>; readonly multi?: true; readonly class: new () => NoInfer<ItemOf<Value>> }\n  | { readonly token: Token<Value>; readonly multi: true; readonly class: new () => NoInfer<ItemOf<Value>> };',
      members: [
        {
          name: 'token',
          group: 'properties',
          signature: 'readonly token: Token<Value>'
        },
        {
          name: 'class',
          group: 'properties',
          signature: 'readonly class: new () => NoInfer<Value> | new () => NoInfer<ItemOf<Value>>'
        },
        {
          name: 'multi',
          group: 'properties',
          signature: 'readonly multi?: boolean'
        }
      ]
    },
    {
      name: 'FactoryProvider',
      kind: 'type',
      signature: 'type FactoryProvider<Value> =\n  | { readonly token: DIToken<Value, false> | (abstract new (...args: never[]) => Value); readonly multi?: false; readonly factory: (owner: Node) => NoInfer<Value> }\n  | { readonly token: DIToken<Value, true>; readonly multi?: true; readonly factory: (owner: Node) => NoInfer<ItemOf<Value>> }\n  | { readonly token: Token<Value>; readonly multi: true; readonly factory: (owner: Node) => NoInfer<ItemOf<Value>> };',
      members: [
        {
          name: 'token',
          group: 'properties',
          signature: 'readonly token: Token<Value>'
        },
        {
          name: 'factory',
          group: 'properties',
          signature: 'readonly factory: (owner: Node) => NoInfer<Value> | (owner: Node) => NoInfer<ItemOf<Value>>'
        },
        {
          name: 'multi',
          group: 'properties',
          signature: 'readonly multi?: boolean'
        }
      ]
    },
    {
      name: 'ExistingProvider',
      kind: 'type',
      signature: 'type ExistingProvider<Value> =\n  | { readonly token: DIToken<Value, false> | (abstract new (...args: never[]) => Value); readonly multi?: false; readonly existing: Token<NoInfer<Value>> }\n  | { readonly token: DIToken<Value, true>; readonly multi?: true; readonly existing: Token<NoInfer<ItemOf<Value>>> }\n  | { readonly token: Token<Value>; readonly multi: true; readonly existing: Token<NoInfer<ItemOf<Value>>> };',
      members: [
        {
          name: 'token',
          group: 'properties',
          signature: 'readonly token: Token<Value>'
        },
        {
          name: 'existing',
          group: 'properties',
          signature: 'readonly existing: Token<NoInfer<Value>> | Token<NoInfer<ItemOf<Value>>>'
        },
        {
          name: 'multi',
          group: 'properties',
          signature: 'readonly multi?: boolean'
        }
      ]
    },
    {
      name: 'InjectOptions',
      kind: 'type',
      signature: 'type InjectOptions = {\n  readonly optional?: boolean;\n  readonly self?: boolean;\n  readonly skipSelf?: boolean;\n  readonly merge?: boolean;\n};',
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
        },
        {
          name: 'merge',
          group: 'options',
          signature: 'readonly merge?: boolean',
          snippets: [MERGE_ACTIONS]
        }
      ],
      usage: [
        { key: 'options', snippets: [INJECT_OPTIONS] }
      ],
      guides: ['dependency-injection/injecting']
    },
    {
      name: 'OptionalInjectOptions',
      kind: 'type',
      signature: 'type OptionalInjectOptions = InjectOptions & {\n  readonly merge?: false;\n};'
    },
    {
      name: 'MergeInjectOptions',
      kind: 'type',
      signature: 'type MergeInjectOptions = InjectOptions & {\n  readonly merge: true;\n};'
    },
    {
      name: 'DITokenOptions',
      kind: 'type',
      signature: 'type DITokenOptions<Value, Multi extends boolean = false> = {\n  readonly factory?: (document: Node) => Value;\n} & (Multi extends true ? Value extends readonly unknown[] ? { readonly multi: true } : never : { readonly multi?: false });',
      members: [
        {
          name: 'factory',
          group: 'options',
          signature: 'readonly factory?: (document: Node) => Value'
        },
        {
          name: 'multi',
          group: 'options',
          signature: 'readonly multi: true'
        }
      ]
    }
  ]
};
