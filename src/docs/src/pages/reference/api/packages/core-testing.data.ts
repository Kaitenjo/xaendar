import { DEFER_TESTING } from '../../../templates/defer/defer.snippets';
import type { ApiPackage } from '../api.data';
import { COUNTER_SPEC, PROVIDERS_SPEC } from './core-testing.snippets';

/**
 * The symbols of `@xaendar/core/testing`.
 */
export const CORE_TESTING_API: ApiPackage = {
  name: '@xaendar/core/testing',
  symbols: [
    {
      name: 'createFixture',
      kind: 'function',
      signature: 'function createFixture<Component extends CustomElement, const Directives extends readonly CustomDirective[] = []>(component: Constructor<Component>, options?: FixtureOptions<Component, Directives>): ComponentFixture<Component>',
      members: [
        {
          name: 'component',
          group: 'parameters',
          signature: 'component: Constructor<Component>'
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: FixtureOptions<Component, Directives>'
        }
      ],
      usage: [
        { key: 'inputsAndEvents', snippets: [COUNTER_SPEC] },
        { key: 'providers', snippets: [PROVIDERS_SPEC] }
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
      signature: 'class ComponentFixture<Component extends CustomElement> {\n  readonly element: Component;\n  query<Name extends keyof HTMLElementTagNameMap>(selector: Name): HTMLElementTagNameMap[Name] | null;\n  query<Found extends Element = Element>(selector: string): Found | null;\n  queryAll<Name extends keyof HTMLElementTagNameMap>(selector: Name): HTMLElementTagNameMap[Name][];\n  queryAll<Found extends Element = Element>(selector: string): Found[];\n  setInputs(values: FixtureInputs<Component>): void;\n  whenStable(options?: WhenStableOptions): Promise<void>;\n  destroy(): void;\n  [Symbol.dispose](): void;\n}',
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
      signature: 'type FixtureOptions<Component extends CustomElement, Directives extends readonly CustomDirective[] = []> = Pick<CreateComponentOptions<Component, Directives>, \'directives\' | \'scope\' | \'content\'> & {\n  target?: Element;\n  inputs?: FixtureInputs<Component>;\n  events?: ExposableBindings<BindableEvents<Component>, ExposedEventListener>;\n};',
      members: [
        {
          name: 'target',
          group: 'options',
          signature: 'target?: Element'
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
    }
  ]
};
