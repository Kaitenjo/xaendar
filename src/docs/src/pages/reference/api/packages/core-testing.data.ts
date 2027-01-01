import { DEFER_TESTING } from '../../../templates/defer/defer.snippets';
import type { ApiPackage } from '../api.data';
import { COUNTER_SPEC, DIRECTIVE_SPEC, FAKE_INTERNALS_SPEC, FIXTURE_PROVIDERS_SPEC, KEYBOARD_SPEC, PROVIDERS_SPEC } from './core-testing.snippets';

/**
 * The symbols of `@xaendar/core/testing`.
 */
export const CORE_TESTING_API: ApiPackage = {
  name: '@xaendar/core/testing',
  symbols: [
    {
      name: 'createFixture',
      kind: 'function',
      signature: 'function createFixture<Component extends CustomElement, const Directives extends readonly CustomDirective[] = [], const Values extends readonly unknown[] = []>(component: Constructor<Component>, options?: FixtureOptions<Component, Directives, Values>): ComponentFixture<Component>',
      members: [
        {
          name: 'component',
          group: 'parameters',
          signature: 'component: Constructor<Component>'
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: FixtureOptions<Component, Directives, Values>'
        }
      ],
      usage: [
        { key: 'inputsAndEvents', snippets: [COUNTER_SPEC] },
        { key: 'providers', snippets: [FIXTURE_PROVIDERS_SPEC, PROVIDERS_SPEC] }
      ],
      guides: ['components/dynamic-creation', 'tools/testing']
    },
    {
      name: 'destroyFixtures',
      kind: 'function',
      signature: 'function destroyFixtures(): void',
      guides: ['tools/testing']
    },
    {
      name: 'whenStable',
      kind: 'function',
      signature: 'function whenStable(options?: WhenStableOptions): Promise<void>',
      members: [
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: WhenStableOptions'
        }
      ],
      guides: ['patterns/async-data', 'tools/testing']
    },
    {
      name: 'WhenStableOptions',
      kind: 'type',
      signature: 'type WhenStableOptions = {\n  resources?: boolean;\n};',
      members: [
        {
          name: 'resources',
          group: 'options',
          signature: 'resources?: boolean'
        }
      ]
    },
    {
      name: 'ComponentFixture',
      kind: 'class',
      signature: 'class ComponentFixture<Component extends CustomElement> {\n  readonly element: Component;\n  query<Name extends keyof HTMLElementTagNameMap>(selector: Name): HTMLElementTagNameMap[Name] | null;\n  query<Found extends Element = Element>(selector: string): Found | null;\n  queryAll<Name extends keyof HTMLElementTagNameMap>(selector: Name): HTMLElementTagNameMap[Name][];\n  queryAll<Found extends Element = Element>(selector: string): Found[];\n  directive<D extends CustomDirective>(selector: string, Directive: Constructor<D>): D | undefined;\n  setInputs(values: FixtureInputs<Component>): void;\n  whenStable(options?: WhenStableOptions): Promise<void>;\n  destroy(): void;\n  [Symbol.dispose](): void;\n}',
      members: [
        {
          name: 'element',
          group: 'properties',
          signature: 'readonly element: Component'
        },
        {
          name: 'query',
          group: 'methods',
          signature: 'query<Found extends Element = Element>(selector: string): Found | null'
        },
        {
          name: 'queryAll',
          group: 'methods',
          signature: 'queryAll<Found extends Element = Element>(selector: string): Found[]'
        },
        {
          name: 'directive',
          group: 'methods',
          signature: 'directive<D extends CustomDirective>(selector: string, Directive: Constructor<D>): D | undefined'
        },
        {
          name: 'setInputs',
          group: 'methods',
          signature: 'setInputs(values: FixtureInputs<Component>): void'
        },
        {
          name: 'whenStable',
          group: 'methods',
          signature: 'whenStable(options?: WhenStableOptions): Promise<void>'
        },
        {
          name: 'destroy',
          group: 'methods',
          signature: 'destroy(): void'
        }
      ],
      guides: ['tools/testing']
    },
    {
      name: 'FixtureOptions',
      kind: 'type',
      signature: 'type FixtureOptions<Component extends CustomElement, Directives extends readonly CustomDirective[] = [], Values extends readonly unknown[] = []> = Pick<CreateComponentOptions<Component, Directives>, \'directives\' | \'scope\' | \'content\'> & {\n  target?: Element;\n  providers?: InjectorProvidersOf<Values>;\n  inputs?: FixtureInputs<Component>;\n  events?: ExposableBindings<BindableEvents<Component>, ExposedEventListener>;\n};',
      members: [
        {
          name: 'target',
          group: 'options',
          signature: 'target?: Element'
        },
        {
          name: 'providers',
          group: 'options',
          signature: 'providers?: InjectorProvidersOf<Values>'
        },
        {
          name: 'inputs',
          group: 'options',
          signature: 'inputs?: FixtureInputs<Component>'
        },
        {
          name: 'events',
          group: 'options',
          signature: 'events?: ExposableBindings<BindableEvents<Component>, ExposedEventListener>'
        },
        {
          name: 'directives',
          group: 'options',
          signature: 'directives?: { [Index in keyof Directives]: CreateComponentDirective<Directives[Index]> }'
        },
        {
          name: 'scope',
          group: 'options',
          signature: 'scope?: ElementScope'
        },
        {
          name: 'content',
          group: 'options',
          signature: 'content?: Node[]'
        }
      ]
    },
    {
      name: 'FixtureInputs',
      kind: 'type',
      signature: 'type FixtureInputs<Component extends CustomElement> = {\n  [Name in keyof ExposableBindings<BindableProperties<Component>, () => unknown>]?: /* the value the input accepts */;\n};'
    },
    {
      name: 'installFakeElementInternals',
      kind: 'function',
      signature: 'function installFakeElementInternals(): Disposable',
      usage: [
        { key: 'formAssociated', snippets: [FAKE_INTERNALS_SPEC] }
      ],
      guides: ['tools/testing', 'patterns/forms']
    },
    {
      name: 'FakeElementInternals',
      kind: 'type',
      signature: 'type FakeElementInternals = ElementInternals & {\n  readonly formValue: File | string | FormData | null;\n  readonly formState: File | string | FormData | null;\n};',
      members: [
        {
          name: 'formValue',
          group: 'properties',
          signature: 'readonly formValue: File | string | FormData | null'
        },
        {
          name: 'formState',
          group: 'properties',
          signature: 'readonly formState: File | string | FormData | null'
        }
      ],
      guides: ['tools/testing', 'patterns/forms']
    },
    {
      name: 'getDirective',
      kind: 'function',
      signature: 'function getDirective<D extends CustomDirective>(element: Element, Directive: Constructor<D>): D | undefined',
      members: [
        {
          name: 'element',
          group: 'parameters',
          signature: 'element: Element'
        },
        {
          name: 'Directive',
          group: 'parameters',
          signature: 'Directive: Constructor<D>'
        }
      ],
      usage: [
        { key: 'formField', snippets: [DIRECTIVE_SPEC] }
      ],
      guides: ['tools/testing', 'patterns/forms']
    },
    {
      name: 'getDirectives',
      kind: 'function',
      signature: 'function getDirectives<D extends CustomDirective>(element: Element, Directive: Constructor<D>): D[]',
      members: [
        {
          name: 'element',
          group: 'parameters',
          signature: 'element: Element'
        },
        {
          name: 'Directive',
          group: 'parameters',
          signature: 'Directive: Constructor<D>'
        }
      ],
      guides: ['tools/testing']
    },
    {
      name: 'getDeferBlocks',
      kind: 'function',
      signature: 'function getDeferBlocks(host: Element): DeferBlockFixture[]',
      members: [
        {
          name: 'host',
          group: 'parameters',
          signature: 'host: Element'
        }
      ],
      usage: [
        { key: 'drivingByHand', snippets: [DEFER_TESTING] }
      ],
      guides: ['templates/defer', 'tools/testing']
    },
    {
      name: 'setDeferBlockBehavior',
      kind: 'function',
      signature: 'function setDeferBlockBehavior(value: DeferBlockBehavior): void',
      members: [
        {
          name: 'value',
          group: 'parameters',
          signature: 'value: DeferBlockBehavior'
        }
      ],
      guides: ['templates/defer', 'tools/testing']
    },
    {
      name: 'DeferBlockFixture',
      kind: 'type',
      signature: 'type DeferBlockFixture = {\n  readonly state: DeferBlockState;\n  render(state: DeferBlockState, error?: unknown): Promise<void>;\n};',
      members: [
        {
          name: 'state',
          group: 'properties',
          signature: 'readonly state: DeferBlockState'
        },
        {
          name: 'render',
          group: 'methods',
          signature: 'render(state: DeferBlockState, error?: unknown): Promise<void>'
        }
      ],
      guides: ['templates/defer', 'tools/testing']
    },
    {
      name: 'DeferBlockState',
      kind: 'type',
      signature: 'type DeferBlockState = \'placeholder\' | \'loading\' | \'complete\' | \'error\';',
      guides: ['templates/defer', 'tools/testing']
    },
    {
      name: 'DeferBlockBehavior',
      kind: 'type',
      signature: 'type DeferBlockBehavior = \'playthrough\' | \'manual\';',
      guides: ['templates/defer', 'tools/testing']
    },
    {
      name: 'press',
      kind: 'function',
      signature: 'function press(keys: string, target?: Element, options?: PressOptions): KeyboardEvent',
      members: [
        {
          name: 'keys',
          group: 'parameters',
          signature: 'keys: string'
        },
        {
          name: 'target',
          group: 'parameters',
          signature: 'target?: Element'
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: PressOptions'
        }
      ],
      usage: [
        { key: 'keyboard', snippets: [KEYBOARD_SPEC] }
      ],
      guides: ['tools/testing', 'templates/events']
    },
    {
      name: 'PressOptions',
      kind: 'type',
      signature: 'type PressOptions = {\n  repeat?: boolean;\n};',
      members: [
        {
          name: 'repeat',
          group: 'options',
          signature: 'repeat?: boolean'
        }
      ]
    },
    {
      name: 'tab',
      kind: 'function',
      signature: 'function tab(options?: TabOptions): Element | null',
      members: [
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: TabOptions'
        }
      ],
      guides: ['tools/testing', 'directives/focus']
    },
    {
      name: 'TabOptions',
      kind: 'type',
      signature: 'type TabOptions = {\n  shift?: boolean;\n};',
      members: [
        {
          name: 'shift',
          group: 'options',
          signature: 'shift?: boolean'
        }
      ]
    },
    {
      name: 'activeElement',
      kind: 'function',
      signature: 'function activeElement(root?: DocumentOrShadowRoot): Element | null',
      members: [
        {
          name: 'root',
          group: 'parameters',
          signature: 'root?: DocumentOrShadowRoot'
        }
      ],
      guides: ['tools/testing']
    },
    {
      name: 'focus',
      kind: 'function',
      signature: 'function focus(element: Element): boolean',
      members: [
        {
          name: 'element',
          group: 'parameters',
          signature: 'element: Element'
        }
      ],
      guides: ['tools/testing']
    },
    {
      name: 'blur',
      kind: 'function',
      signature: 'function blur(element?: Element): void',
      members: [
        {
          name: 'element',
          group: 'parameters',
          signature: 'element?: Element'
        }
      ],
      guides: ['tools/testing']
    },
    {
      name: 'typeText',
      kind: 'function',
      signature: 'function typeText(field: HTMLInputElement | HTMLTextAreaElement, text: string, options?: TypeTextOptions): void',
      members: [
        {
          name: 'field',
          group: 'parameters',
          signature: 'field: HTMLInputElement | HTMLTextAreaElement'
        },
        {
          name: 'text',
          group: 'parameters',
          signature: 'text: string'
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: TypeTextOptions'
        }
      ],
      usage: [
        { key: 'typing', snippets: [KEYBOARD_SPEC] }
      ],
      guides: ['tools/testing']
    },
    {
      name: 'TypeTextOptions',
      kind: 'type',
      signature: 'type TypeTextOptions = {\n  replace?: boolean;\n  change?: boolean;\n};',
      members: [
        {
          name: 'replace',
          group: 'options',
          signature: 'replace?: boolean'
        },
        {
          name: 'change',
          group: 'options',
          signature: 'change?: boolean'
        }
      ]
    },
    {
      name: 'clearText',
      kind: 'function',
      signature: 'function clearText(field: HTMLInputElement | HTMLTextAreaElement, options?: ClearTextOptions): void',
      members: [
        {
          name: 'field',
          group: 'parameters',
          signature: 'field: HTMLInputElement | HTMLTextAreaElement'
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: ClearTextOptions'
        }
      ],
      guides: ['tools/testing']
    },
    {
      name: 'ClearTextOptions',
      kind: 'type',
      signature: 'type ClearTextOptions = {\n  change?: boolean;\n};',
      members: [
        {
          name: 'change',
          group: 'options',
          signature: 'change?: boolean'
        }
      ]
    },
    {
      name: 'selectOption',
      kind: 'function',
      signature: 'function selectOption(select: HTMLSelectElement, ...values: string[]): void',
      members: [
        {
          name: 'select',
          group: 'parameters',
          signature: 'select: HTMLSelectElement'
        },
        {
          name: 'values',
          group: 'parameters',
          signature: '...values: string[]'
        }
      ],
      guides: ['tools/testing']
    },
    {
      name: 'setChecked',
      kind: 'function',
      signature: 'function setChecked(input: HTMLInputElement, checked?: boolean): void',
      members: [
        {
          name: 'input',
          group: 'parameters',
          signature: 'input: HTMLInputElement'
        },
        {
          name: 'checked',
          group: 'parameters',
          signature: 'checked?: boolean'
        }
      ],
      guides: ['tools/testing']
    }
  ]
};
