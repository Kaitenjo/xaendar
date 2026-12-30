import { ATTACH_SHADOW, COPY_BUTTON, DELEGATES_FOCUS, MANUAL_SLOTS, NON_LITERAL_OPTIONS, NOTE_PANEL, WEB_COMPONENT_OPTIONS } from '../../../components/anatomy/anatomy.snippets';
import { CREATE_COMPONENT, CREATE_COMPONENT_CONTENT } from '../../../components/dynamic-creation/dynamic-creation.snippets';
import { MANUAL_SUBCLASS } from '../../../components/inheritance/inheritance.snippets';
import { PROPERTY_OPTIONS, PROPERTY_TYPE, READ_ONLY_INPUT, TRANSFORM_TYPE } from '../../../components/inputs/inputs.snippets';
import { CONNECTED_CALLBACK, LIFECYCLE_HOOKS } from '../../../components/lifecycle/lifecycle.snippets';
import { EVENT_DECLARATION, MEMBER_NAME_CLASH } from '../../../components/outputs/outputs.snippets';
import { QUERY_DECORATORS, QUERY_REQUIRED } from '../../../components/queries/queries.snippets';
import { SCOPED_ELEMENTS_CREATE_COMPONENT, SCOPED_ELEMENTS_SCOPES } from '../../../components/scoped-elements/scoped-elements.snippets';
import { SEVERAL_STYLESHEETS } from '../../../components/styling/styling.snippets';
import { MODEL_DECLARATION } from '../../../components/two-way-binding/two-way-binding.snippets';
import { LEAVE_HANDLER_DIRECTIVE } from '../../../directives/animations/animations.snippets';
import { CONSTRUCTOR_ACCESS, HOST_DIRECTIVE } from '../../../directives/custom/custom.snippets';
import { DIRECTIVE_REGISTRATION } from '../../../directives/overview/overview.snippets';
import { TRUSTED_URLS } from '../../../templates/binding/binding.snippets';
import { HYDRATE_COMPONENT } from '../../../tools/ssr/progressive-hydration/progressive-hydration.snippets';
import { TRANSFER_STATE_COMPONENT, TRANSFER_STATE_ENTRY } from '../../../tools/ssr/transfer-state/transfer-state.snippets';
import type { ApiPackage } from '../api.data';
import { ATTRIBUTE_INPUT, CANCELABLE_EVENT, CREATE_COMPONENT_DIRECTIVES, CREATE_COMPONENT_GROUPS, CUSTOM_DIRECTIVE, DIRECTIVE_CREATE_COMPONENT, DIRECTIVE_KINDS, HOST_ATTRIBUTE, HOST_ATTRIBUTE_VALUES, HOST_BINDINGS_DIRECTIVE, HOST_DIRECTIVE_MEMBERS, HOST_LISTENER, HOST_LISTENER_KEYS, HOST_LISTENER_TARGETS, INPUT_LOCAL_COPY, MODEL_CREATE_COMPONENT, MODEL_DIRECTIVE, MODEL_HOST_DIRECTIVE, MODEL_WRITE, OUTPUT_DISPATCH, QUERY_CONTENT, QUERY_CONTENT_DESCENDANTS, QUERY_CONTENT_OPTIONS, QUERY_ELEMENT, QUERY_READ, QUERY_SIGNAL_READ, QUERY_TARGET_NATIVE, QUERY_TIMING, REFLECT_INPUT, STANDALONE_CREATE_COMPONENT, STRUCTURAL_DIRECTIVE } from './core.snippets';

/**
 * The symbols of `@xaendar/core`.
 */
export const CORE_API: ApiPackage = {
  name: '@xaendar/core',
  symbols: [
    {
      name: 'WebComponent',
      kind: 'decorator',
      signature: 'function WebComponent<T extends CustomElement>(options: WebComponentOptions): ClassDecorator<T>',
      members: [
        {
          name: 'selector',
          group: 'options',
          signature: 'selector: string',
          snippets: ['components/invalid-selector-error.txt']
        },
        {
          name: 'extends',
          group: 'options',
          signature: 'extends?: keyof HTMLElementTagNameMap',
          snippets: [COPY_BUTTON, 'components/built-in-options-errors.txt']
        },
        {
          name: 'templateUrl',
          group: 'options',
          signature: 'templateUrl?: string',
          snippets: ['components/missing-template-error.txt']
        },
        {
          name: 'styleUrl',
          group: 'options',
          signature: 'styleUrl?: string | readonly string[]',
          snippets: [SEVERAL_STYLESHEETS, 'components/css-limits.css']
        },
        {
          name: 'hostDirectives',
          group: 'options',
          signature: 'hostDirectives?: Array<Constructor<CustomDirective> | HostDirectiveOptions>',
          snippets: [HOST_DIRECTIVE]
        },
        {
          name: 'ssr',
          group: 'options',
          signature: 'ssr?: WebComponentSsrOptions',
          snippets: [HYDRATE_COMPONENT]
        },
        {
          name: 'shadowRoot',
          group: 'options',
          signature: 'shadowRoot?: ShadowRootOptions',
          snippets: [DELEGATES_FOCUS]
        }
      ],
      usage: [
        { key: 'declaring', snippets: [WEB_COMPONENT_OPTIONS] },
        { key: 'literals', snippets: [NON_LITERAL_OPTIONS, 'components/non-literal-options-error.txt'] },
        { key: 'registration', snippets: ['components/duplicate-selector-error.txt'] }
      ],
      guides: ['components/anatomy', 'components/registration', 'components/styling', 'directives/custom', 'tools/ssr/overview', 'tools/ssr/progressive-hydration', 'tools/ssr/client-only']
    },
    {
      name: 'Directive',
      kind: 'decorator',
      signature: 'function Directive<T extends CustomDirective | StructuralDirective>(options: DirectiveOptions): ClassDecorator<T>',
      members: [
        {
          name: 'selector',
          group: 'options',
          signature: 'selector: string',
          snippets: ['directives/duplicate-selector-error.txt']
        }
      ],
      usage: [
        { key: 'declaring', snippets: [DIRECTIVE_KINDS, 'directives/directive-syntax.html'] },
        { key: 'importing', snippets: [DIRECTIVE_REGISTRATION, 'directives/not-imported-error.txt'] },
        { key: 'prefix', snippets: ['directives/wrong-kind-error.txt', 'directives/missing-registration-error.txt'] }
      ],
      guides: ['directives/overview', 'directives/custom', 'directives/structural']
    },
    {
      name: 'Property',
      kind: 'decorator',
      signature: 'function Property<Value extends InputSignal<ActualValue, IncomingValue>, IncomingValue = Value extends InputSignal<unknown, infer Type> ? Type : unknown, ActualValue = Value extends InputSignal<infer Type, unknown> ? Type : unknown>(value?: NoInfer<ActualValue>, options?: InputSignalOptions<ActualValue, IncomingValue> & { alias?: string}): AccessorDecorator<CustomElement | CustomDirective | StructuralDirective, InputSignal<ActualValue, IncomingValue>>',
      members: [
        {
          name: 'Property.required',
          group: 'variants',
          signature: 'Property.required<ActualValue = unknown, IncomingValue = ActualValue>(options?: InputSignalOptions<ActualValue, IncomingValue> & { alias?: string}): AccessorDecorator<CustomElement | CustomDirective | StructuralDirective, InputSignal<ActualValue, IncomingValue>>',
          snippets: ['components/required-error.txt', 'components/required-branch-error.txt']
        },
        {
          name: 'value',
          group: 'parameters',
          signature: 'value?: NoInfer<ActualValue>',
          snippets: [PROPERTY_TYPE]
        },
        {
          name: 'alias',
          group: 'options',
          signature: 'alias?: string'
        },
        {
          name: 'transform',
          group: 'options',
          signature: 'transform?: (value: IncomingValue) => ActualValue',
          snippets: [TRANSFORM_TYPE]
        },
        {
          name: 'equals',
          group: 'options',
          signature: 'equals?: SignalEqual<ActualValue>'
        },
        {
          name: 'watched',
          group: 'options',
          signature: 'watched?: (this: Signal.State<ActualValue>) => void'
        },
        {
          name: 'unwatched',
          group: 'options',
          signature: 'unwatched?: (this: Signal.State<ActualValue>) => void'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [PROPERTY_OPTIONS] },
        { key: 'binding', snippets: ['components/static-number-error.txt'] },
        { key: 'reading', snippets: [READ_ONLY_INPUT] }
      ],
      guides: ['components/inputs', 'templates/binding', 'signals/options', 'directives/custom']
    },
    {
      name: 'Model',
      kind: 'decorator',
      signature: 'function Model<Value extends ModelSignal<ActualValue>, ActualValue = Value extends ModelSignal<infer Type> ? Type : unknown>(value?: NoInfer<ActualValue>, options?: Omit<InputSignalOptions<ActualValue>, \'transform\'> & { alias?: string; event?: Partial<EventOptions> }): AccessorDecorator<CustomElement | CustomDirective, ModelSignal<ActualValue>>',
      members: [
        {
          name: 'Model.required',
          group: 'variants',
          signature: 'Model.required<ActualValue = unknown>(options?: Omit<InputSignalOptions<ActualValue>, \'transform\'> & { alias?: string; event?: Partial<EventOptions> }): AccessorDecorator<CustomElement | CustomDirective, ModelSignal<ActualValue>>',
          snippets: ['components/required-error.txt']
        },
        {
          name: 'value',
          group: 'parameters',
          signature: 'value?: NoInfer<ActualValue>'
        },
        {
          name: 'alias',
          group: 'options',
          signature: 'alias?: string'
        },
        {
          name: 'event',
          group: 'options',
          signature: 'event?: Partial<EventOptions>'
        },
        {
          name: 'equals',
          group: 'options',
          signature: 'equals?: SignalEqual<ActualValue>'
        },
        {
          name: 'watched',
          group: 'options',
          signature: 'watched?: (this: Signal.State<ActualValue>) => void'
        },
        {
          name: 'unwatched',
          group: 'options',
          signature: 'unwatched?: (this: Signal.State<ActualValue>) => void'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [MODEL_DECLARATION] },
        { key: 'binding', snippets: ['components/two-way-binding.html'] },
        { key: 'directives', snippets: [MODEL_DIRECTIVE, MODEL_HOST_DIRECTIVE] },
        { key: 'outside', snippets: [MODEL_CREATE_COMPONENT] },
        { key: 'errors', snippets: ['components/two-way-binding-errors.txt'] }
      ],
      guides: ['components/two-way-binding', 'components/inputs', 'directives/custom', 'components/dynamic-creation']
    },
    {
      name: 'Attribute',
      kind: 'decorator',
      signature: 'function Attribute<Incoming = never>(option?: string | ((value: string) => Incoming)): <This extends CustomElement | CustomDirective | StructuralDirective, Value extends InputSignal<unknown, unknown>>(target: ClassAccessorDecoratorTarget<This, Value>, context: ClassAccessorDecoratorContext<This, Value>) => Pick<ClassAccessorDecoratorResult<This, Value>, \'init\'>',
      members: [
        {
          name: 'option',
          group: 'parameters',
          signature: 'option?: string | ((value: string) => Incoming)'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [ATTRIBUTE_INPUT] }
      ],
      guides: ['components/inputs']
    },
    {
      name: 'Reflected',
      kind: 'decorator',
      signature: 'function Reflected(name?: string): <This extends CustomElement | CustomDirective, Value extends InputSignal<unknown, unknown>>(target: ClassAccessorDecoratorTarget<This, Value>, context: ClassAccessorDecoratorContext<This, Value>) => void',
      members: [
        {
          name: 'name',
          group: 'parameters',
          signature: 'name?: string'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [REFLECT_INPUT] }
      ],
      guides: ['components/host-bindings', 'components/inputs']
    },
    {
      name: 'Event',
      kind: 'decorator',
      signature: 'function Event<Data = void>(options?: Partial<EventOptions>): AccessorDecorator<CustomElement | CustomDirective, Output<Data>>',
      members: [
        {
          name: 'bubbles',
          group: 'options',
          signature: 'bubbles?: boolean'
        },
        {
          name: 'cancelable',
          group: 'options',
          signature: 'cancelable?: boolean',
          snippets: [CANCELABLE_EVENT]
        },
        {
          name: 'composed',
          group: 'options',
          signature: 'composed?: boolean'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [EVENT_DECLARATION] },
        { key: 'names', snippets: ['components/unknown-event-warning.txt', MEMBER_NAME_CLASH] }
      ],
      guides: ['components/outputs', 'templates/events', 'directives/custom']
    },
    {
      name: 'Query',
      kind: 'decorator',
      signature: 'function Query<ElementType extends HTMLElement = HTMLElement, Target extends QueryTarget = string>(target: Target): AccessorDecorator<CustomElement, QuerySignal<QueryElement<Target, ElementType> | null>>\nfunction Query<ElementType extends Element = HTMLElement>(target: QueryTarget, options: { read: \'element\' }): AccessorDecorator<CustomElement, QuerySignal<ElementType | null>>\nfunction Query<Read extends Constructor<CustomDirective>>(target: QueryTarget, options: { read: Read }): AccessorDecorator<CustomElement, QuerySignal<InstanceType<Read> | null>>',
      members: [
        {
          name: 'Query.required',
          group: 'variants',
          signature: 'Query.required<ElementType extends HTMLElement = HTMLElement, Target extends QueryTarget = string>(target: Target, options?: QueryOptions): AccessorDecorator<CustomElement, QuerySignal<QueryElement<Target, ElementType>>>',
          snippets: [QUERY_REQUIRED]
        },
        {
          name: 'Query.all',
          group: 'variants',
          signature: 'Query.all<ElementType extends HTMLElement = HTMLElement, Target extends QueryTarget = string>(target: Target): AccessorDecorator<CustomElement, QuerySignal<QueryElement<Target, ElementType>[]>>'
        },
        {
          name: 'Query.ref',
          group: 'variants',
          signature: 'Query.ref<ElementType extends Element = HTMLElement>(name: string, options?: QueryOptions): AccessorDecorator<CustomElement, QuerySignal<ElementType | null>>'
        },
        {
          name: 'Query.refRequired',
          group: 'variants',
          signature: 'Query.refRequired<ElementType extends Element = HTMLElement>(name: string, options?: QueryOptions): AccessorDecorator<CustomElement, QuerySignal<ElementType>>'
        },
        {
          name: 'Query.refAll',
          group: 'variants',
          signature: 'Query.refAll<ElementType extends Element = HTMLElement>(name: string): AccessorDecorator<CustomElement, QuerySignal<ElementType[]>>'
        },
        {
          name: 'Query.content',
          group: 'variants',
          signature: 'Query.content<ElementType extends HTMLElement = HTMLElement, Target extends QueryTarget = string>(target: Target, options?: QueryContentOptions & QueryOptions): AccessorDecorator<CustomElement, QuerySignal<QueryElement<Target, ElementType> | null>>'
        },
        {
          name: 'Query.contentRequired',
          group: 'variants',
          signature: 'Query.contentRequired<ElementType extends HTMLElement = HTMLElement, Target extends QueryTarget = string>(target: Target, options?: QueryContentOptions & QueryOptions): AccessorDecorator<CustomElement, QuerySignal<QueryElement<Target, ElementType>>>'
        },
        {
          name: 'Query.contentAll',
          group: 'variants',
          signature: 'Query.contentAll<ElementType extends HTMLElement = HTMLElement, Target extends QueryTarget = string>(target: Target, options?: QueryContentOptions): AccessorDecorator<CustomElement, QuerySignal<QueryElement<Target, ElementType>[]>>'
        },
        {
          name: 'Query.contentTemplate',
          group: 'variants',
          signature: 'Query.contentTemplate<Params extends unknown[] = []>(name: string): AccessorDecorator<CustomElement, QuerySignal<TemplateRef<Params> | null>>'
        },
        {
          name: 'Query.contentTemplateRequired',
          group: 'variants',
          signature: 'Query.contentTemplateRequired<Params extends unknown[] = []>(name: string): AccessorDecorator<CustomElement, QuerySignal<TemplateRef<Params>>>'
        },
        {
          name: 'Query.contentTemplateAll',
          group: 'variants',
          signature: 'Query.contentTemplateAll<Params extends unknown[] = []>(name: string): AccessorDecorator<CustomElement, QuerySignal<readonly ContentTemplate<Params>[]>>'
        },
        {
          name: 'target',
          group: 'parameters',
          signature: 'target: QueryTarget',
          snippets: ['components/query-undecorated-error.txt']
        },
        {
          name: 'name',
          group: 'parameters',
          signature: 'name: string'
        },
        {
          name: 'read',
          group: 'options',
          signature: 'read?: QueryRead',
          snippets: [QUERY_READ]
        },
        {
          name: 'descendants',
          group: 'options',
          signature: 'descendants?: boolean'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [QUERY_DECORATORS] },
        { key: 'timing', snippets: [QUERY_TIMING] },
        { key: 'content', snippets: [QUERY_CONTENT, QUERY_CONTENT_OPTIONS] },
        { key: 'state' }
      ],
      guides: ['components/queries', 'components/content-queries', 'components/content-projection', 'components/dom-apis', 'templates/element-refs']
    },
    {
      name: 'HostAttribute',
      kind: 'decorator',
      signature: 'function HostAttribute<Name extends string>(name: Name): HostAttributeDecorator<HostAttributeValue<Name>>\n\ntype HostAttributeValue<Name extends string> =\n  Name extends \'class\' | \'style\' ? string | null | undefined\n  : Name extends `style.--${string}` ? string | number | null | undefined\n  : Name extends `style.${string}.${string}` ? number | null | undefined\n  : Name extends `style.${string}` ? string | number | null | undefined\n  : unknown;\n\ntype HostAttributeDecorator<Allowed> = {\n  <This extends CustomElement | CustomDirective, Value extends Allowed | (() => Allowed)>(value: undefined, context: ClassFieldDecoratorContext<This, Value>): void;\n  <This extends CustomElement | CustomDirective, Value extends Allowed | (() => Allowed)>(value: (this: This) => Value, context: ClassGetterDecoratorContext<This, Value>): void;\n  <This extends CustomElement | CustomDirective, Value extends Allowed | (() => Allowed)>(value: ClassAccessorDecoratorTarget<This, Value>, context: ClassAccessorDecoratorContext<This, Value>): void;\n};',
      members: [
        {
          name: 'name',
          group: 'parameters',
          signature: 'name: Name'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [HOST_ATTRIBUTE] },
        { key: 'values', snippets: [HOST_ATTRIBUTE_VALUES] },
        { key: 'timing' },
        { key: 'conflicts' },
        { key: 'directives', snippets: [HOST_BINDINGS_DIRECTIVE] },
        { key: 'errors', snippets: ['api/core/host-bindings-errors.txt', 'api/core/host-bindings-structural-error.txt'] }
      ],
      guides: ['components/host-bindings', 'components/styling', 'directives/custom']
    },
    {
      name: 'HostListener',
      kind: 'decorator',
      signature: 'function HostListener<Name extends string>(name: Name, options?: Pick<AddEventListenerOptions, \'capture\' | \'once\' | \'passive\'>): HostListenerDecorator<HostListenerEvent<Name>>\n\ntype HostListenerEvent<Name extends string> =\n  Name extends `window:${infer EventName}` ? KeyEventName<EventName> extends keyof WindowEventMap ? WindowEventMap[KeyEventName<EventName>] : Event\n  : Name extends `document:${infer EventName}` ? KeyEventName<EventName> extends keyof DocumentEventMap ? DocumentEventMap[KeyEventName<EventName>] : Event\n  : KeyEventName<Name> extends keyof HTMLElementEventMap ? HTMLElementEventMap[KeyEventName<Name>] : Event;\n\ntype KeyEventName<Name extends string> = Name extends `${infer Event extends \'keydown\' | \'keyup\'}.${string}` ? Event : Name;\n\ntype HostListenerDecorator<EventType extends Event> = <This extends CustomElement | CustomDirective>(value: (this: This, event: EventType) => unknown, context: ClassMethodDecoratorContext<This, (this: This, event: EventType) => unknown>) => void;',
      members: [
        {
          name: 'name',
          group: 'parameters',
          signature: 'name: Name'
        },
        {
          name: 'capture',
          group: 'options',
          signature: 'capture?: boolean'
        },
        {
          name: 'once',
          group: 'options',
          signature: 'once?: boolean'
        },
        {
          name: 'passive',
          group: 'options',
          signature: 'passive?: boolean'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [HOST_LISTENER] },
        { key: 'targets', snippets: [HOST_LISTENER_TARGETS] },
        { key: 'keyEvents', snippets: [HOST_LISTENER_KEYS] },
        { key: 'reach' },
        { key: 'timing' },
        { key: 'directives', snippets: [HOST_BINDINGS_DIRECTIVE] },
        { key: 'errors', snippets: ['api/core/host-bindings-errors.txt', 'api/core/host-bindings-structural-error.txt'] }
      ],
      guides: ['components/host-bindings', 'components/outputs', 'templates/events', 'directives/custom']
    },
    {
      name: 'CustomElement',
      kind: 'class',
      signature: 'class CustomElement extends HTMLElement {\n  readonly hostDirectives: HostDirectives;\n  onInit?(): void;\n  afterRender?(): void;\n  effect(fn: () => void, options?: EffectOptions): () => void;\n  onDestroy?(): void;\n  onDisconnect?(): void;\n  onConnect?(): void;\n}',
      members: [
        {
          name: 'hostDirectives',
          group: 'properties',
          signature: 'readonly hostDirectives: HostDirectives',
          snippets: [HOST_DIRECTIVE]
        },
        {
          name: 'onInit',
          group: 'methods',
          signature: 'onInit?(): void'
        },
        {
          name: 'afterRender',
          group: 'methods',
          signature: 'afterRender?(): void'
        },
        {
          name: 'onDestroy',
          group: 'methods',
          signature: 'onDestroy?(): void'
        },
        {
          name: 'onDisconnect',
          group: 'methods',
          signature: 'onDisconnect?(): void'
        },
        {
          name: 'onConnect',
          group: 'methods',
          signature: 'onConnect?(): void'
        },
        {
          name: 'effect',
          group: 'methods',
          signature: 'effect(fn: () => void, options?: EffectOptions): () => void'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [LIFECYCLE_HOOKS, 'components/lifecycle-order.txt'] },
        { key: 'callbacks', snippets: [CONNECTED_CALLBACK, ATTACH_SHADOW] },
        { key: 'decorated', snippets: [MANUAL_SUBCLASS] },
        { key: 'names', snippets: [MEMBER_NAME_CLASH] }
      ],
      guides: ['components/anatomy', 'components/lifecycle', 'components/dom-apis', 'components/inheritance', 'components/dynamic-creation', 'signals/effects']
    },
    {
      name: 'CustomDirective',
      kind: 'class',
      signature: 'abstract class CustomDirective<T extends Element = Element> {\n  get element(): T;\n  onInit?(): void;\n  afterRender?(): void;\n  effect(fn: () => void, options?: EffectOptions): () => void;\n  dispatchEvent(event: CustomEvent): boolean;\n  onDestroy?(): void;\n  onDisconnect?(): void;\n  onConnect?(): void;\n}',
      members: [
        {
          name: 'element',
          group: 'properties',
          signature: 'get element(): T'
        },
        {
          name: 'onInit',
          group: 'methods',
          signature: 'onInit?(): void',
          snippets: [CONSTRUCTOR_ACCESS]
        },
        {
          name: 'afterRender',
          group: 'methods',
          signature: 'afterRender?(): void'
        },
        {
          name: 'onDestroy',
          group: 'methods',
          signature: 'onDestroy?(): void'
        },
        {
          name: 'onDisconnect',
          group: 'methods',
          signature: 'onDisconnect?(): void'
        },
        {
          name: 'onConnect',
          group: 'methods',
          signature: 'onConnect?(): void'
        },
        {
          name: 'effect',
          group: 'methods',
          signature: 'effect(fn: () => void, options?: EffectOptions): () => void'
        },
        {
          name: 'dispatchEvent',
          group: 'methods',
          signature: 'dispatchEvent(event: CustomEvent): boolean'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [CUSTOM_DIRECTIVE, 'api/core/custom-directive-usage.html'] },
        { key: 'conditional', snippets: ['directives/conditional-directive-syntax.html'] }
      ],
      guides: ['directives/custom', 'directives/overview', 'directives/conditional', 'components/dynamic-creation']
    },
    {
      name: 'StructuralDirective',
      kind: 'class',
      signature: 'abstract class StructuralDirective {\n  abstract shouldRender(): boolean | Promise<boolean>;\n}',
      members: [
        {
          name: 'shouldRender',
          group: 'methods',
          signature: 'abstract shouldRender(): boolean | Promise<boolean>'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [STRUCTURAL_DIRECTIVE, 'api/core/structural-directive-usage.html'] },
        { key: 'limits', snippets: ['directives/structural-errors.txt'] }
      ],
      guides: ['directives/structural', 'directives/conditional', 'directives/overview']
    },
    {
      name: 'Output',
      kind: 'class',
      signature: 'class Output<Value = void> {\n  dispatch: (...args: Value extends void ? [options?: EventOptions] : [value: Value, options?: EventOptions]) => void;\n}',
      members: [
        {
          name: 'dispatch',
          group: 'methods',
          signature: 'dispatch: (...args: Value extends void ? [options?: EventOptions] : [value: Value, options?: EventOptions]) => void',
          snippets: [OUTPUT_DISPATCH]
        }
      ],
      usage: [
        { key: 'declaring', snippets: [EVENT_DECLARATION] }
      ],
      guides: ['components/outputs', 'directives/custom']
    },
    {
      name: 'EventOptions',
      kind: 'class',
      signature: 'class EventOptions implements EventInit {\n  constructor(options: Partial<EventOptions>);\n  get bubbles(): boolean | undefined;\n  get cancelable(): boolean | undefined;\n  get composed(): boolean | undefined;\n}',
      members: [
        {
          name: 'bubbles',
          group: 'properties',
          signature: 'get bubbles(): boolean | undefined'
        },
        {
          name: 'cancelable',
          group: 'properties',
          signature: 'get cancelable(): boolean | undefined'
        },
        {
          name: 'composed',
          group: 'properties',
          signature: 'get composed(): boolean | undefined'
        }
      ],
      usage: [
        { key: 'emission', snippets: [EVENT_DECLARATION] }
      ],
      guides: ['components/outputs']
    },
    {
      name: 'WebComponentOptions',
      kind: 'type',
      signature: 'type WebComponentOptions = {\n  selector: string;\n  hostDirectives?: Array<Constructor<CustomDirective> | HostDirectiveOptions>;\n  ssr?: WebComponentSsrOptions;\n} & ({\n  extends?: undefined;\n  styleUrl?: string | readonly string[];\n  templateUrl: string;\n  shadowRoot?: ShadowRootOptions;\n} | {\n  extends: ShadowHostTagName;\n  styleUrl?: string | readonly string[];\n  templateUrl?: string;\n  shadowRoot?: ShadowRootOptions;\n} | {\n  extends: Exclude<keyof HTMLElementTagNameMap, ShadowHostTagName>;\n  styleUrl?: undefined;\n  templateUrl?: undefined;\n  shadowRoot?: undefined;\n});\n\ntype ShadowHostTagName = \'article\' | \'aside\' | \'blockquote\' | \'body\' | \'div\' | \'footer\' | \'h1\' | \'h2\' | \'h3\' | \'h4\' | \'h5\' | \'h6\' | \'header\' | \'main\' | \'nav\' | \'p\' | \'section\' | \'span\';',
      members: [
        {
          name: 'selector',
          group: 'properties',
          signature: 'selector: string'
        },
        {
          name: 'extends',
          group: 'properties',
          signature: 'extends?: keyof HTMLElementTagNameMap'
        },
        {
          name: 'hostDirectives',
          group: 'properties',
          signature: 'hostDirectives?: Array<Constructor<CustomDirective> | HostDirectiveOptions>'
        },
        {
          name: 'shadowRoot',
          group: 'properties',
          signature: 'shadowRoot?: ShadowRootOptions'
        },
        {
          name: 'ssr',
          group: 'properties',
          signature: 'ssr?: WebComponentSsrOptions'
        },
        {
          name: 'styleUrl',
          group: 'properties',
          signature: 'styleUrl?: string | readonly string[]'
        },
        {
          name: 'templateUrl',
          group: 'properties',
          signature: 'templateUrl?: string'
        }
      ],
      guides: ['components/anatomy']
    },
    {
      name: 'WebComponentSsrOptions',
      kind: 'type',
      signature: `type WebComponentSsrOptions = {
  static?: false;
} & ({
  hydrate?: 'load' | 'idle' | 'visible' | 'interaction' | 'hover' | 'never';
  render?: undefined;
} | {
  hydrate?: 'load' | 'idle' | 'visible' | 'interaction' | 'hover';
  render: false;
});`,
      members: [
        {
          name: 'hydrate',
          group: 'properties',
          signature: 'hydrate?: \'load\' | \'idle\' | \'visible\' | \'interaction\' | \'hover\' | \'never\''
        },
        {
          name: 'render',
          group: 'properties',
          signature: 'render?: false'
        },
        {
          name: 'static',
          group: 'properties',
          signature: 'static?: false'
        }
      ],
      guides: ['tools/ssr/progressive-hydration', 'tools/ssr/client-only', 'tools/ssr/static-components']
    },
    {
      name: 'ShadowRootOptions',
      kind: 'type',
      signature: 'type ShadowRootOptions = Pick<ShadowRootInit, \'delegatesFocus\' | \'serializable\' | \'slotAssignment\'>;',
      members: [
        {
          name: 'delegatesFocus',
          group: 'properties',
          signature: 'delegatesFocus?: boolean',
          snippets: [DELEGATES_FOCUS]
        },
        {
          name: 'slotAssignment',
          group: 'properties',
          signature: 'slotAssignment?: \'named\' | \'manual\'',
          snippets: [MANUAL_SLOTS]
        },
        {
          name: 'serializable',
          group: 'properties',
          signature: 'serializable?: boolean'
        }
      ],
      guides: ['components/anatomy']
    },
    {
      name: 'DirectiveOptions',
      kind: 'type',
      signature: 'type DirectiveOptions = {\n  selector: string;\n};',
      members: [
        {
          name: 'selector',
          group: 'properties',
          signature: 'selector: string'
        }
      ],
      guides: ['directives/overview']
    },
    {
      name: 'HostDirectiveOptions',
      kind: 'type',
      signature: 'type HostDirectiveOptions = {\n  directive: Constructor<CustomDirective>;\n  properties?: HostDirectiveMember[];\n  events?: HostDirectiveMember[];\n};',
      members: [
        {
          name: 'directive',
          group: 'properties',
          signature: 'directive: Constructor<CustomDirective>'
        },
        {
          name: 'properties',
          group: 'properties',
          signature: 'properties?: HostDirectiveMember[]'
        },
        {
          name: 'events',
          group: 'properties',
          signature: 'events?: HostDirectiveMember[]'
        }
      ],
      usage: [
        { key: 'exposing', snippets: [HOST_DIRECTIVE, 'directives/host-directive-usage.html'] },
        { key: 'errors', snippets: ['api/core/host-directive-errors.txt'] }
      ],
      guides: ['directives/custom']
    },
    {
      name: 'HostDirectiveMember',
      kind: 'type',
      signature: 'type HostDirectiveMember = string | {\n  name: string;\n  alias: string;\n};',
      members: [
        {
          name: 'name',
          group: 'properties',
          signature: 'name: string'
        },
        {
          name: 'alias',
          group: 'properties',
          signature: 'alias: string'
        }
      ],
      usage: [
        { key: 'forms', snippets: [HOST_DIRECTIVE_MEMBERS, 'api/core/host-directive-members-usage.html'] }
      ],
      guides: ['directives/custom']
    },
    {
      name: 'HostDirectives',
      kind: 'type',
      signature: 'type HostDirectives = Omit<ReadonlyMap<Constructor<CustomDirective>, CustomDirective>, \'get\'> & {\n  get<Directive extends CustomDirective>(directive: Constructor<Directive>): Directive | undefined;\n};',
      members: [
        {
          name: 'get',
          group: 'methods',
          signature: 'get<Directive extends CustomDirective>(directive: Constructor<Directive>): Directive | undefined'
        }
      ],
      usage: [
        { key: 'template', snippets: [HOST_DIRECTIVE] }
      ],
      guides: ['directives/custom']
    },
    {
      name: 'CreateComponentOptions',
      kind: 'type',
      signature: 'type CreateComponentOptions<Component, Directives extends readonly CustomDirective[] = CustomDirective[]> = {\n  target?: Element;\n  owner?: CustomElement | CustomDirective;\n  properties?: Array<{ [input: string]: () => unknown; condition?: () => boolean }>;\n  events?: Array<{ [event: string]: (event: Event) => unknown; condition?: () => boolean }>;\n  directives?: { [Index in keyof Directives]: Constructor<Directives[Index]> | { directive: Constructor<Directives[Index]>; condition?: () => boolean; properties?: …; events?: … } };\n  scope?: ElementScope;\n  content?: Node[];\n} & ({ target: Element } | { owner: CustomElement | CustomDirective });',
      members: [
        {
          name: 'target',
          group: 'properties',
          signature: 'target?: Element'
        },
        {
          name: 'owner',
          group: 'properties',
          signature: 'owner?: CustomElement | CustomDirective'
        },
        {
          name: 'properties',
          group: 'properties',
          signature: 'properties?: Array<{ [input: string]: () => unknown; condition?: () => boolean }>',
          snippets: [CREATE_COMPONENT_GROUPS]
        },
        {
          name: 'events',
          group: 'properties',
          signature: 'events?: Array<{ [event: string]: (event: Event) => unknown; condition?: () => boolean }>'
        },
        {
          name: 'directives',
          group: 'properties',
          signature: 'directives?: { [Index in keyof Directives]: Constructor<Directives[Index]> | { directive: Constructor<Directives[Index]>; condition?: () => boolean; properties?: …; events?: … } }',
          snippets: [CREATE_COMPONENT_DIRECTIVES]
        },
        {
          name: 'scope',
          group: 'properties',
          signature: 'scope?: ElementScope',
          snippets: [SCOPED_ELEMENTS_CREATE_COMPONENT]
        },
        {
          name: 'content',
          group: 'properties',
          signature: 'content?: Node[]',
          snippets: [CREATE_COMPONENT_CONTENT]
        }
      ],
      usage: [
        { key: 'errors', snippets: ['api/core/create-component-errors.txt'] }
      ],
      guides: ['components/dynamic-creation', 'components/scoped-elements']
    },
    {
      name: 'CreateComponentOptionsWithOptionalTarget',
      kind: 'type',
      signature: 'type CreateComponentOptionsWithOptionalTarget<Component, Directives extends readonly CustomDirective[] = CustomDirective[]> = Omit<CreateComponentOptions<Component, Directives>, \'owner\' | \'target\'> & { target?: Element };',
      members: [
        {
          name: 'target',
          group: 'properties',
          signature: 'target?: Element'
        }
      ],
      guides: ['components/dynamic-creation']
    },
    {
      name: 'ComponentRef',
      kind: 'type',
      signature: 'type ComponentRef<Component> = {\n  readonly element: Component;\n  destroy: () => void;\n};',
      members: [
        {
          name: 'element',
          group: 'properties',
          signature: 'readonly element: Component'
        },
        {
          name: 'destroy',
          group: 'methods',
          signature: 'destroy: () => void'
        }
      ],
      guides: ['components/dynamic-creation']
    },
    {
      name: 'ContentTemplate',
      kind: 'type',
      signature: 'type ContentTemplate<Params extends unknown[] = []> = {\n  readonly template: TemplateRef<Params>;\n  readonly attributes: Readonly<Record<string, string>>;\n};',
      members: [
        {
          name: 'template',
          group: 'properties',
          signature: 'readonly template: TemplateRef<Params>'
        },
        {
          name: 'attributes',
          group: 'properties',
          signature: 'readonly attributes: Readonly<Record<string, string>>'
        }
      ],
      guides: ['templates/reusable-templates']
    },
    {
      name: 'ElementEventMap',
      kind: 'type',
      signature: `type ElementEventMap<Element> = Omit<HTMLElementEventMap, Outputs<Element> | ModelChangeName<Element>>
  & { [Name in Outputs<Element>]: CustomEvent<OutputDetail<Element[Name]>> }
  & { [Event in ModelChangeName<Element>]: CustomEvent<ModelChangeValue<Element, Event>> };`,
      guides: ['tools/integrations', 'components/outputs']
    },
    {
      name: 'ElementProperties',
      kind: 'type',
      signature: `type ElementProperties<Element> = {
  -readonly [Name in Inputs<Element>]?: IncomingValue<Element[Name]>;
};`,
      guides: ['tools/integrations']
    },
    {
      name: 'TemplateRef',
      kind: 'type',
      signature: 'type TemplateRef<Params extends unknown[] = []> = {\n  readonly __template: (...params: Params) => void;\n};',
      guides: ['templates/reusable-templates']
    },
    {
      name: 'getTransferState',
      kind: 'function',
      signature: 'function getTransferState<Value>(key: string): Value | undefined',
      members: [
        {
          name: 'key',
          group: 'parameters',
          signature: 'key: string'
        }
      ],
      usage: [
        { key: 'reading', snippets: [TRANSFER_STATE_COMPONENT] },
        { key: 'giving', snippets: [TRANSFER_STATE_ENTRY] }
      ],
      guides: ['tools/ssr/transfer-state']
    },
    {
      name: 'onLeave',
      kind: 'function',
      signature: 'function onLeave(element: Element, handler: (element: Element) => Promise<void> | void): void',
      members: [
        {
          name: 'element',
          group: 'parameters',
          signature: 'element: Element'
        },
        {
          name: 'handler',
          group: 'parameters',
          signature: 'handler: (element: Element) => Promise<void> | void'
        }
      ],
      usage: [
        { key: 'directive', snippets: [LEAVE_HANDLER_DIRECTIVE] }
      ],
      guides: ['directives/animations', 'directives/custom']
    },
    {
      name: 'createComponent',
      kind: 'function',
      signature: 'function createComponent<Component extends CustomElement, const Directives extends readonly CustomDirective[] = []>(component: Constructor<Component>, options: CreateComponentOptions<Component, Directives>): ComponentRef<Component>',
      members: [
        {
          name: 'component',
          group: 'parameters',
          signature: 'component: Constructor<Component>'
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options: CreateComponentOptions<Component, Directives>'
        }
      ],
      usage: [
        { key: 'root', snippets: [STANDALONE_CREATE_COMPONENT] },
        { key: 'owned', snippets: [CREATE_COMPONENT] },
        { key: 'directive', snippets: [DIRECTIVE_CREATE_COMPONENT] }
      ],
      guides: ['components/dynamic-creation']
    },
    {
      name: 'createScope',
      kind: 'function',
      signature: 'function createScope(name: string, options: ElementScopeOptions): ElementScope',
      members: [
        {
          name: 'name',
          group: 'parameters',
          signature: 'name: string'
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options: ElementScopeOptions'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [SCOPED_ELEMENTS_SCOPES, 'components/scoped-template.html'] }
      ],
      guides: ['components/scoped-elements']
    },
    {
      name: 'ElementScope',
      kind: 'type',
      signature: 'type ElementScope = {\n  readonly name: string;\n  readonly registry: CustomElementRegistry;\n  readonly directives: ReadonlyMap<string, Constructor<CustomDirective | StructuralDirective>> | undefined;\n};',
      members: [
        {
          name: 'name',
          group: 'properties',
          signature: 'readonly name: string'
        },
        {
          name: 'registry',
          group: 'properties',
          signature: 'readonly registry: CustomElementRegistry'
        },
        {
          name: 'directives',
          group: 'properties',
          signature: 'readonly directives: ReadonlyMap<string, Constructor<CustomDirective | StructuralDirective>> | undefined'
        }
      ],
      guides: ['components/scoped-elements']
    },
    {
      name: 'ElementScopeOptions',
      kind: 'type',
      signature: 'type ElementScopeOptions = {\n  readonly elements?: Readonly<Record<string, Constructor<CustomElement>>>;\n  readonly directives?: Readonly<Record<string, Constructor<CustomDirective | StructuralDirective>>>;\n};',
      members: [
        {
          name: 'elements',
          group: 'properties',
          signature: 'readonly elements?: Readonly<Record<string, Constructor<CustomElement>>>'
        },
        {
          name: 'directives',
          group: 'properties',
          signature: 'readonly directives?: Readonly<Record<string, Constructor<CustomDirective | StructuralDirective>>>'
        }
      ],
      guides: ['components/scoped-elements']
    },
    {
      name: 'customElementOf',
      kind: 'function',
      signature: 'function customElementOf<Element extends HTMLElement>(base: Constructor<Element>): Constructor<CustomElement & Element>',
      members: [
        {
          name: 'base',
          group: 'parameters',
          signature: 'base: Constructor<Element>'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [COPY_BUTTON, 'components/copy-button-usage.html'] },
        { key: 'template', snippets: [NOTE_PANEL, 'components/note-panel-usage.html'] },
        { key: 'errors', snippets: ['components/built-in-options-errors.txt', 'components/is-attribute-errors.txt'] },
        { key: 'support' }
      ],
      guides: ['components/anatomy']
    },
    {
      name: 'trustUrl',
      kind: 'function',
      signature: 'function trustUrl(url: string): SafeUrl',
      members: [
        {
          name: 'url',
          group: 'parameters',
          signature: 'url: string'
        }
      ],
      usage: [
        { key: 'binding', snippets: [TRUSTED_URLS, 'templates/place-map.html'] }
      ],
      guides: ['templates/binding', 'components/security']
    },
    {
      name: 'trustResourceUrl',
      kind: 'function',
      signature: 'function trustResourceUrl(url: string): SafeResourceUrl',
      members: [
        {
          name: 'url',
          group: 'parameters',
          signature: 'url: string'
        }
      ],
      usage: [
        { key: 'binding', snippets: [TRUSTED_URLS, 'templates/place-map.html', 'templates/untrusted-resource-warning.txt'] }
      ],
      guides: ['templates/binding', 'components/security']
    },
    {
      name: 'sanitizeUrl',
      kind: 'function',
      signature: 'function sanitizeUrl(url: string | SafeUrl): string | null',
      members: [
        {
          name: 'url',
          group: 'parameters',
          signature: 'url: string | SafeUrl'
        }
      ],
      guides: ['templates/binding', 'components/security']
    },
    {
      name: 'sanitizeResourceUrl',
      kind: 'function',
      signature: 'function sanitizeResourceUrl(url: string | SafeUrl): string | null',
      members: [
        {
          name: 'url',
          group: 'parameters',
          signature: 'url: string | SafeUrl'
        }
      ],
      guides: ['templates/binding', 'components/security']
    },
    {
      name: 'SafeUrl',
      kind: 'type',
      signature: 'interface SafeUrl {\n  readonly url: string;\n  readonly resource: boolean;\n  toString(): string;\n}',
      members: [
        {
          name: 'url',
          group: 'properties',
          signature: 'readonly url: string'
        },
        {
          name: 'resource',
          group: 'properties',
          signature: 'readonly resource: boolean'
        },
        {
          name: 'toString',
          group: 'methods',
          signature: 'toString(): string'
        }
      ],
      guides: ['templates/binding', 'components/security']
    },
    {
      name: 'SafeResourceUrl',
      kind: 'type',
      signature: 'interface SafeResourceUrl extends SafeUrl {\n  readonly resource: true;\n}',
      members: [
        {
          name: 'resource',
          group: 'properties',
          signature: 'readonly resource: true'
        }
      ],
      guides: ['templates/binding', 'components/security']
    },
    {
      name: 'InputSignal',
      kind: 'type',
      signature: `type InputSignal<ActualValue = unknown, IncomingValue = ActualValue> = Pick<Signal.State<ActualValue>, 'get'> & {
  (): ActualValue;
}`,
      members: [
        {
          name: 'get',
          group: 'methods',
          signature: 'get(): ActualValue'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [PROPERTY_OPTIONS] },
        { key: 'narrowerTypes', snippets: [PROPERTY_TYPE] },
        { key: 'readOnly', snippets: [READ_ONLY_INPUT, INPUT_LOCAL_COPY, MODEL_WRITE] }
      ],
      guides: ['components/inputs']
    },
    {
      name: 'Aliased',
      kind: 'type',
      signature: `type Aliased<Signal extends InputSignal, Alias extends string> = Signal & {
  readonly [INPUT_ALIAS]: Alias;
}`,
      usage: [
        { key: 'declaring', snippets: [PROPERTY_OPTIONS, PROPERTY_TYPE] }
      ],
      guides: ['components/inputs']
    },
    {
      name: 'ModelSignal',
      kind: 'type',
      signature: `type ModelSignal<Value = unknown> = InputSignal<Value> & {
  set(value: Value): void;
  update(updater: (previous: Value) => Value): void;
}`,
      members: [
        {
          name: 'get',
          group: 'methods',
          signature: 'get(): Value'
        },
        {
          name: 'set',
          group: 'methods',
          signature: 'set(value: Value): void'
        },
        {
          name: 'update',
          group: 'methods',
          signature: 'update(updater: (previous: Value) => Value): void'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [MODEL_DECLARATION] },
        { key: 'binding', snippets: ['components/two-way-binding.html'] },
        { key: 'instead', snippets: [MODEL_WRITE] }
      ],
      guides: ['components/two-way-binding', 'components/inputs']
    },
    {
      name: 'QuerySignal',
      kind: 'type',
      signature: `type QuerySignal<Value = unknown> = Pick<Signal.State<Value>, 'get'> & {
  (): Value;
}`,
      members: [
        {
          name: 'get',
          group: 'methods',
          signature: 'get(): Value'
        }
      ],
      usage: [
        { key: 'declaring', snippets: [QUERY_DECORATORS] },
        { key: 'whenToRead', snippets: [QUERY_SIGNAL_READ] },
        { key: 'required', snippets: [QUERY_REQUIRED] }
      ],
      guides: ['components/queries', 'components/content-queries']
    },
    {
      name: 'InputSignalOptions',
      kind: 'type',
      signature: `type InputSignalOptions<ActualValue = unknown, IncomingValue = ActualValue> = SignalOptions<NoInfer<ActualValue>> & {
  transform?: (value: IncomingValue) => ActualValue;
}`,
      members: [
        {
          name: 'transform',
          group: 'properties',
          signature: 'transform?: (value: IncomingValue) => ActualValue',
          snippets: [TRANSFORM_TYPE]
        },
        {
          name: 'equals',
          group: 'properties',
          signature: 'equals?: SignalEqual<ActualValue>'
        },
        {
          name: 'watched',
          group: 'properties',
          signature: 'watched?: (this: Signal.State<ActualValue>) => void'
        },
        {
          name: 'unwatched',
          group: 'properties',
          signature: 'unwatched?: (this: Signal.State<ActualValue>) => void'
        }
      ],
      usage: [
        { key: 'passing', snippets: [PROPERTY_OPTIONS] }
      ],
      guides: ['components/inputs', 'signals/options']
    },
    {
      name: 'QueryTarget',
      kind: 'type',
      signature: 'type QueryTarget = string | Constructor<HTMLElement> | Constructor<CustomDirective>',
      members: [
        {
          name: 'selector',
          group: 'variants',
          signature: 'string'
        },
        {
          name: 'class',
          group: 'variants',
          signature: 'Constructor<HTMLElement>',
          snippets: [QUERY_TARGET_NATIVE]
        },
        {
          name: 'directive',
          group: 'variants',
          signature: 'Constructor<CustomDirective>'
        }
      ],
      usage: [
        { key: 'kinds', snippets: [QUERY_DECORATORS] }
      ],
      guides: ['components/queries', 'components/content-queries', 'directives/custom']
    },
    {
      name: 'QueryElement',
      kind: 'type',
      signature: `type QueryElement<Target extends QueryTarget, ElementType extends HTMLElement> =
  Target extends string ? ElementType : InstanceType<Exclude<Target, string>>`,
      usage: [
        { key: 'resolving', snippets: [QUERY_ELEMENT] }
      ],
      guides: ['components/queries', 'components/content-queries']
    },
    {
      name: 'QueryContentOptions',
      kind: 'type',
      signature: `type QueryContentOptions = {
  descendants?: boolean;
}`,
      members: [
        {
          name: 'descendants',
          group: 'properties',
          signature: 'descendants?: boolean'
        }
      ],
      usage: [
        { key: 'choosing', snippets: [QUERY_CONTENT_DESCENDANTS] }
      ],
      guides: ['components/content-queries', 'components/content-projection']
    },
    {
      name: 'QueryOptions',
      kind: 'type',
      signature: `type QueryOptions = {
  read?: QueryRead;
}`,
      members: [
        {
          name: 'read',
          group: 'properties',
          signature: 'read?: QueryRead'
        }
      ],
      usage: [
        { key: 'reading', snippets: [QUERY_READ] }
      ],
      guides: ['components/queries']
    },
    {
      name: 'QueryRead',
      kind: 'type',
      signature: "type QueryRead = 'element' | Constructor<CustomDirective>",
      members: [
        {
          name: 'element',
          group: 'variants',
          signature: "'element'"
        },
        {
          name: 'directive',
          group: 'variants',
          signature: 'Constructor<CustomDirective>'
        }
      ],
      guides: ['components/queries']
    }
  ]
};
