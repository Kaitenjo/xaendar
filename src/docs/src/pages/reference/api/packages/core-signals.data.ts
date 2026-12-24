import { PROPERTY_OPTIONS, PROPERTY_TYPE, READ_ONLY_INPUT, TRANSFORM_TYPE } from '../../../components/inputs/inputs.snippets';
import { QUERY_DECORATORS, QUERY_REQUIRED } from '../../../components/queries/queries.snippets';
import { MODEL_DECLARATION } from '../../../components/two-way-binding/two-way-binding.snippets';
import { COMPUTED_THIS } from '../../../signals/computed/computed.snippets';
import { INFINITE_LOOP } from '../../../signals/effects/effects.snippets';
import { SIGNAL_API } from '../../../signals/overview/overview.snippets';
import { MEMBERS, STORE } from '../../../signals/shared-state/shared-state.snippets';
import { EXTERNAL, ITERABLE, RXJS, SEARCH, WATCH_CLEANUP } from '../../../signals/utilities/utilities.snippets';
import type { ApiPackage } from '../api.data';
import { API_FROM_EVENT, COMPUTED_EQUALS, COMPUTED_MEMBER, COMPUTED_WRITABLE, EFFECT_BATCHING, EFFECT_CLEANUP, EFFECT_COMPONENT, INPUT_LOCAL_COPY, MODEL_WRITE, QUERY_CONTENT_DESCENDANTS, QUERY_ELEMENT, QUERY_SIGNAL_READ, QUERY_TARGET_NATIVE, RESOURCE_COMPONENT, RESOURCE_STANDALONE, RESOURCE_TEMPLATE, SIGNAL_COMPONENT, SIGNAL_EQUALS, SIGNAL_IDENTITY, SIGNAL_WATCHED, UNTRACKED_CALL, UNTRACKED_READ } from './core-signals.snippets';
import { QUERY_READ } from './core.snippets';

/**
 * The symbols of `@xaendar/core/signals`.
 */
export const CORE_SIGNALS_API: ApiPackage = {
  name: '@xaendar/core/signals',
  symbols: [
    {
      name: 'signal',
      kind: 'function',
      alsoFrom: 'signals/standalone',
      signature: 'function signal<T = unknown>(value: T, options?: SignalOptions<T>): Signal<T>',
      members: [
        {
          name: 'value',
          group: 'parameters',
          signature: 'value: T'
        },
        {
          name: 'equals',
          group: 'options',
          signature: 'equals?: SignalEqual<T>',
          snippets: [SIGNAL_EQUALS]
        },
        {
          name: 'watched',
          group: 'options',
          signature: 'watched?: (this: Signal.State<T> | Signal.Computed<T>) => void',
          snippets: [SIGNAL_WATCHED]
        },
        {
          name: 'unwatched',
          group: 'options',
          signature: 'unwatched?: (this: Signal.State<T> | Signal.Computed<T>) => void'
        }
      ],
      usage: [
        { key: 'readingAndWriting', snippets: [SIGNAL_API] },
        { key: 'identity', snippets: [SIGNAL_IDENTITY] },
        { key: 'inAComponent', snippets: [SIGNAL_COMPONENT, 'api/core-signals/signal-component.html'] }
      ],
      guides: ['essentials/signals', 'signals/overview', 'signals/options', 'signals/shared-state']
    },
    {
      name: 'computed',
      kind: 'function',
      alsoFrom: 'signals/standalone',
      signature: `function computed<Value = unknown>(value: (this: Signal.Computed<Value>) => Value, options?: Pick<SignalOptions<Value>, 'equals'> & { writable?: false }): Computed<Value>;
function computed<Value = unknown>(value: (this: Signal.Computed<Value>, previous: Value | undefined) => Value, options: Pick<SignalOptions<Value>, 'equals'> & { writable: true }): WritableComputed<Value>;`,
      members: [
        {
          name: 'value',
          group: 'parameters',
          signature: 'value: (this: Signal.Computed<Value>, previous: Value | undefined) => Value',
          snippets: [COMPUTED_THIS]
        },
        {
          name: 'equals',
          group: 'options',
          signature: 'equals?: SignalEqual<Value>',
          snippets: [COMPUTED_EQUALS]
        },
        {
          name: 'writable',
          group: 'options',
          signature: 'writable?: boolean',
          snippets: [COMPUTED_WRITABLE]
        }
      ],
      usage: [
        { key: 'inAClass', snippets: [COMPUTED_MEMBER] },
        { key: 'errors' }
      ],
      guides: ['essentials/signals', 'signals/computed', 'signals/shared-state']
    },
    {
      name: 'effect',
      kind: 'function',
      alsoFrom: 'signals/standalone',
      signature: 'function effect(fn: () => void, options?: EffectOptions): () => void',
      members: [
        {
          name: 'fn',
          group: 'parameters',
          signature: 'fn: () => void'
        },
        {
          name: 'onBeforeRun',
          group: 'options',
          signature: 'onBeforeRun?: () => void'
        },
        {
          name: 'onAfterRun',
          group: 'options',
          signature: 'onAfterRun?: () => void'
        },
        {
          name: 'onCleanup',
          group: 'options',
          signature: 'onCleanup?: () => void',
          snippets: [EFFECT_CLEANUP]
        }
      ],
      usage: [
        { key: 'batching', snippets: [EFFECT_BATCHING] },
        { key: 'components', snippets: [EFFECT_COMPONENT] },
        { key: 'errors' },
        { key: 'loops', snippets: [INFINITE_LOOP] }
      ],
      guides: ['essentials/signals', 'signals/effects', 'components/lifecycle']
    },
    {
      name: 'untracked',
      kind: 'function',
      alsoFrom: 'signals/standalone',
      signature: 'const untracked: <T>(fn: () => T) => T',
      members: [
        {
          name: 'fn',
          group: 'parameters',
          signature: 'fn: () => T'
        }
      ],
      usage: [
        { key: 'currentValue', snippets: [UNTRACKED_READ] },
        { key: 'callingCode', snippets: [UNTRACKED_CALL] },
        { key: 'update' },
        { key: 'polyfill', snippets: ['installation/missing-signals-error.txt'] }
      ],
      guides: ['signals/untracked']
    },
    {
      name: 'resource',
      kind: 'function',
      alsoFrom: 'signals/standalone',
      signature: `function resource<Value, Params>(params: () => Params | undefined, loader: ResourceLoader<Params, Value>, options: ResourceOptions<Params, Value> & { readonly defaultValue: NoInfer<Value> }): Resource<Value>;
function resource<Value, Params>(params: () => Params | undefined, loader: ResourceLoader<Params, Value>, options?: ResourceOptions<Params, Value>): Resource<Value | undefined>;`,
      members: [
        {
          name: 'params',
          group: 'parameters',
          signature: 'params: () => Params | undefined'
        },
        {
          name: 'loader',
          group: 'parameters',
          signature: 'loader: ResourceLoader<Params, Value>'
        },
        {
          name: 'owner',
          group: 'options',
          signature: 'readonly owner?: EffectOwner',
          snippets: [RESOURCE_COMPONENT]
        },
        {
          name: 'defaultValue',
          group: 'options',
          signature: 'readonly defaultValue?: NoInfer<Value>'
        },
        {
          name: 'equals',
          group: 'options',
          signature: 'readonly equals?: (a: Params, b: Params) => boolean'
        },
        {
          name: 'key',
          group: 'options',
          signature: 'readonly key?: string | ((params: Params) => string | undefined)'
        },
        {
          name: 'stream',
          group: 'options',
          signature: 'readonly stream?: boolean'
        }
      ],
      usage: [
        { key: 'template', snippets: [RESOURCE_TEMPLATE] },
        { key: 'lifecycle' },
        { key: 'server' },
        { key: 'standalone', snippets: [RESOURCE_STANDALONE] }
      ],
      guides: ['patterns/async-data', 'signals/effects']
    },
    {
      name: 'watch',
      kind: 'function',
      alsoFrom: 'signals/standalone',
      signature: `function watch<Value, Immediate extends boolean = false>(source: () => Value, callback: WatchCallback<Value, Immediate extends true ? Value | undefined : Value>, options?: WatchOptions<Value, Immediate>): () => void;
function watch<const Sources extends readonly (() => unknown)[], Immediate extends boolean = false>(sources: Sources, callback: WatchCallback<WatchedValues<Sources>, Immediate extends true ? WatchedValues<Sources> | undefined : WatchedValues<Sources>>, options?: WatchOptions<WatchedValues<Sources>, Immediate>): () => void;`,
      members: [
        {
          name: 'source',
          group: 'parameters',
          signature: 'source: () => Value | readonly (() => unknown)[]'
        },
        {
          name: 'callback',
          group: 'parameters',
          signature: 'callback: WatchCallback<Value, Previous>'
        },
        {
          name: 'owner',
          group: 'options',
          signature: 'readonly owner?: EffectOwner'
        },
        {
          name: 'immediate',
          group: 'options',
          signature: 'readonly immediate?: Immediate'
        },
        {
          name: 'equals',
          group: 'options',
          signature: 'readonly equals?: (value: Value, previous: Value) => boolean'
        }
      ],
      usage: [
        { key: 'cleanup', snippets: [WATCH_CLEANUP] }
      ],
      guides: ['signals/utilities']
    },
    {
      name: 'debounced',
      kind: 'function',
      alsoFrom: 'signals/standalone',
      signature: 'function debounced<Value>(source: () => Value, delay: number): Computed<Value>',
      members: [
        {
          name: 'source',
          group: 'parameters',
          signature: 'source: () => Value'
        },
        {
          name: 'delay',
          group: 'parameters',
          signature: 'delay: number'
        }
      ],
      usage: [
        { key: 'search', snippets: [SEARCH] }
      ],
      guides: ['signals/utilities']
    },
    {
      name: 'throttled',
      kind: 'function',
      alsoFrom: 'signals/standalone',
      signature: 'function throttled<Value>(source: () => Value, interval: number): Computed<Value>',
      members: [
        {
          name: 'source',
          group: 'parameters',
          signature: 'source: () => Value'
        },
        {
          name: 'interval',
          group: 'parameters',
          signature: 'interval: number'
        }
      ],
      guides: ['signals/utilities']
    },
    {
      name: 'fromEvent',
      kind: 'function',
      alsoFrom: 'signals/standalone',
      signature: `function fromEvent<Target extends EventTarget, Type extends EventName<Target>, Value>(target: Target | (() => Target), type: Type | readonly Type[], read: () => Value): Computed<Value>;
function fromEvent<Target extends EventTarget, Type extends EventName<Target>>(target: Target | (() => Target), type: Type | readonly Type[]): Computed<EventOf<Target, Type> | undefined>;`,
      members: [
        {
          name: 'target',
          group: 'parameters',
          signature: 'target: Target | (() => Target)'
        },
        {
          name: 'type',
          group: 'parameters',
          signature: 'type: Type | readonly Type[]'
        },
        {
          name: 'read',
          group: 'parameters',
          signature: 'read: () => Value'
        }
      ],
      usage: [
        { key: 'window', snippets: [API_FROM_EVENT] }
      ],
      guides: ['signals/utilities']
    },
    {
      name: 'fromObservable',
      kind: 'function',
      alsoFrom: 'signals/standalone',
      signature: 'function fromObservable<Source extends ObservableLike, Initial = undefined>(source: Source | (() => Source | undefined), options?: SourceOptions<Initial>): Computed<ObservedValue<Source> | Initial>',
      members: [
        {
          name: 'source',
          group: 'parameters',
          signature: 'source: Source | (() => Source | undefined)'
        },
        {
          name: 'initial',
          group: 'options',
          signature: 'readonly initial: Initial'
        }
      ],
      usage: [
        { key: 'rxjs', snippets: [RXJS] }
      ],
      guides: ['signals/utilities']
    },
    {
      name: 'fromAsyncIterable',
      kind: 'function',
      alsoFrom: 'signals/standalone',
      signature: 'function fromAsyncIterable<Value, Initial = undefined>(source: (context: IterableContext) => AsyncIterable<Value> | undefined, options?: SourceOptions<Initial>): Computed<Value | Initial>',
      members: [
        {
          name: 'source',
          group: 'parameters',
          signature: 'source: (context: IterableContext) => AsyncIterable<Value> | undefined'
        },
        {
          name: 'initial',
          group: 'options',
          signature: 'readonly initial: Initial'
        }
      ],
      usage: [
        { key: 'request', snippets: [ITERABLE] }
      ],
      guides: ['signals/utilities']
    },
    {
      name: 'fromExternal',
      kind: 'function',
      alsoFrom: 'signals/standalone',
      signature: 'function fromExternal<Value>(subscribe: (changed: () => void) => (() => void) | void, read: () => Value): Computed<Value>',
      members: [
        {
          name: 'subscribe',
          group: 'parameters',
          signature: 'subscribe: (changed: () => void) => (() => void) | void'
        },
        {
          name: 'read',
          group: 'parameters',
          signature: 'read: () => Value'
        }
      ],
      usage: [
        { key: 'stores', snippets: [EXTERNAL] }
      ],
      guides: ['signals/utilities']
    },
    {
      name: 'Signal',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `type Signal<Value = unknown> = Pick<Signal.State<Value>, 'get' | 'set'> & {
  (): Value;
  update(updater: (prev: Value) => Value): void;
  asReadonly(): ReadonlySignal<Value>;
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
          signature: 'set(newValue: Value): void'
        },
        {
          name: 'update',
          group: 'methods',
          signature: 'update(updater: (prev: Value) => Value): void'
        },
        {
          name: 'asReadonly',
          group: 'methods',
          signature: 'asReadonly(): ReadonlySignal<Value>'
        }
      ],
      usage: [
        { key: 'annotating', snippets: [MEMBERS] }
      ],
      guides: ['signals/overview', 'signals/shared-state']
    },
    {
      name: 'ReadonlySignal',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `type ReadonlySignal<Value = unknown> = Pick<Signal.State<Value>, 'get'> & {
  (): Value;
}`,
      members: [
        {
          name: 'get',
          group: 'methods',
          signature: 'get(): Value'
        }
      ],
      guides: ['signals/shared-state']
    },
    {
      name: 'Computed',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `type Computed<Value = unknown> = Pick<Signal.Computed<Value>, 'get'> & {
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
        { key: 'readOnlyViews', snippets: [STORE] }
      ],
      guides: ['signals/computed', 'signals/shared-state']
    },
    {
      name: 'WritableComputed',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `type WritableComputed<Value = unknown> = Computed<Value> & {
  set(value: Value): void;
  update(updater: (previous: Value) => Value): void;
  asReadonly(): Computed<Value>;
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
        },
        {
          name: 'asReadonly',
          group: 'methods',
          signature: 'asReadonly(): Computed<Value>'
        }
      ],
      guides: ['signals/computed']
    },
    {
      name: 'Resource',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `interface Resource<Value> extends ReadonlyResource<Value> {
  hasValue(): this is Resource<Exclude<Value, undefined>>;
  reload(): boolean;
  set(value: Value): void;
  update(updater: (value: Value) => Value): void;
  asReadonly(): ReadonlyResource<Value>;
  [Symbol.dispose](): void;
}`,
      members: [
        {
          name: 'reload',
          group: 'methods',
          signature: 'reload(): boolean'
        },
        {
          name: 'set',
          group: 'methods',
          signature: 'set(value: Value): void'
        },
        {
          name: 'update',
          group: 'methods',
          signature: 'update(updater: (value: Value) => Value): void'
        },
        {
          name: 'asReadonly',
          group: 'methods',
          signature: 'asReadonly(): ReadonlyResource<Value>'
        },
        {
          name: 'dispose',
          group: 'methods',
          signature: '[Symbol.dispose](): void'
        }
      ],
      guides: ['patterns/async-data']
    },
    {
      name: 'ReadonlyResource',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `interface ReadonlyResource<Value> {
  (): Value;
  get(): Value;
  status(): ResourceStatus;
  error(): unknown;
  isLoading(): boolean;
  hasValue(): this is ReadonlyResource<Exclude<Value, undefined>>;
}`,
      members: [
        {
          name: 'get',
          group: 'methods',
          signature: 'get(): Value'
        },
        {
          name: 'status',
          group: 'methods',
          signature: 'status(): ResourceStatus'
        },
        {
          name: 'error',
          group: 'methods',
          signature: 'error(): unknown'
        },
        {
          name: 'isLoading',
          group: 'methods',
          signature: 'isLoading(): boolean'
        },
        {
          name: 'hasValue',
          group: 'methods',
          signature: 'hasValue(): this is ReadonlyResource<Exclude<Value, undefined>>'
        }
      ],
      guides: ['patterns/async-data']
    },
    {
      name: 'ResourceStatus',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: "type ResourceStatus = 'idle' | 'loading' | 'reloading' | 'resolved' | 'error' | 'local'",
      members: [
        { name: 'idle', group: 'variants', signature: "'idle'" },
        { name: 'loading', group: 'variants', signature: "'loading'" },
        { name: 'reloading', group: 'variants', signature: "'reloading'" },
        { name: 'resolved', group: 'variants', signature: "'resolved'" },
        { name: 'error', group: 'variants', signature: "'error'" },
        { name: 'local', group: 'variants', signature: "'local'" }
      ],
      guides: ['patterns/async-data']
    },
    {
      name: 'ResourceLoader',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: 'type ResourceLoader<Params, Value> = (context: ResourceLoaderContext<Params>) => Value | PromiseLike<Value>',
      guides: ['patterns/async-data']
    },
    {
      name: 'ResourceLoaderContext',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `type ResourceLoaderContext<Params> = {
  readonly params: Params;
  readonly abortSignal: AbortSignal;
}`,
      members: [
        {
          name: 'params',
          group: 'properties',
          signature: 'readonly params: Params'
        },
        {
          name: 'abortSignal',
          group: 'properties',
          signature: 'readonly abortSignal: AbortSignal'
        }
      ],
      guides: ['patterns/async-data']
    },
    {
      name: 'ResourceOptions',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `type ResourceOptions<Params, Value> = {
  readonly owner?: EffectOwner;
  readonly defaultValue?: NoInfer<Value>;
  readonly equals?: (a: Params, b: Params) => boolean;
  readonly key?: string | ((params: Params) => string | undefined);
  readonly stream?: boolean;
}`,
      members: [
        {
          name: 'owner',
          group: 'properties',
          signature: 'readonly owner?: EffectOwner'
        },
        {
          name: 'defaultValue',
          group: 'properties',
          signature: 'readonly defaultValue?: NoInfer<Value>'
        },
        {
          name: 'equals',
          group: 'properties',
          signature: 'readonly equals?: (a: Params, b: Params) => boolean'
        },
        {
          name: 'key',
          group: 'properties',
          signature: 'readonly key?: string | ((params: Params) => string | undefined)'
        },
        {
          name: 'stream',
          group: 'properties',
          signature: 'readonly stream?: boolean'
        }
      ],
      guides: ['patterns/async-data', 'tools/ssr/transfer-state', 'tools/ssr/streaming']
    },
    {
      name: 'EffectOwner',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `type EffectOwner = {
  effect(fn: () => void, options?: EffectOptions): () => void;
}`,
      members: [
        {
          name: 'effect',
          group: 'methods',
          signature: 'effect(fn: () => void, options?: EffectOptions): () => void'
        }
      ],
      guides: ['patterns/async-data', 'signals/utilities']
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
      name: 'EffectOptions',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `type EffectOptions = {
  onCleanup?: () => void;
  onBeforeRun?: () => void;
  onAfterRun?: () => void;
}`,
      members: [
        {
          name: 'onBeforeRun',
          group: 'properties',
          signature: 'onBeforeRun?: () => void'
        },
        {
          name: 'onAfterRun',
          group: 'properties',
          signature: 'onAfterRun?: () => void'
        },
        {
          name: 'onCleanup',
          group: 'properties',
          signature: 'onCleanup?: () => void'
        }
      ],
      guides: ['signals/effects']
    },
    {
      name: 'WatchCallback',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: 'type WatchCallback<Value, Previous = Value> = (value: Value, previous: Previous, onCleanup: (cleanup: () => void) => void) => void',
      members: [
        {
          name: 'value',
          group: 'parameters',
          signature: 'value: Value'
        },
        {
          name: 'previous',
          group: 'parameters',
          signature: 'previous: Previous'
        },
        {
          name: 'onCleanup',
          group: 'parameters',
          signature: 'onCleanup: (cleanup: () => void) => void'
        }
      ],
      guides: ['signals/utilities']
    },
    {
      name: 'WatchOptions',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `type WatchOptions<Value, Immediate extends boolean = boolean> = {
  readonly owner?: EffectOwner;
  readonly immediate?: Immediate;
  readonly equals?: (value: Value, previous: Value) => boolean;
}`,
      members: [
        {
          name: 'owner',
          group: 'properties',
          signature: 'readonly owner?: EffectOwner'
        },
        {
          name: 'immediate',
          group: 'properties',
          signature: 'readonly immediate?: Immediate'
        },
        {
          name: 'equals',
          group: 'properties',
          signature: 'readonly equals?: (value: Value, previous: Value) => boolean'
        }
      ],
      guides: ['signals/utilities']
    },
    {
      name: 'WatchedValues',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: 'type WatchedValues<Sources extends readonly (() => unknown)[]> = { -readonly [Index in keyof Sources]: ReturnType<Sources[Index]> }',
      guides: ['signals/utilities']
    },
    {
      name: 'SourceOptions',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `type SourceOptions<Initial> = {
  readonly initial: Initial;
}`,
      members: [
        {
          name: 'initial',
          group: 'properties',
          signature: 'readonly initial: Initial'
        }
      ],
      guides: ['signals/utilities']
    },
    {
      name: 'IterableContext',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `type IterableContext = {
  readonly abortSignal: AbortSignal;
}`,
      members: [
        {
          name: 'abortSignal',
          group: 'properties',
          signature: 'readonly abortSignal: AbortSignal'
        }
      ],
      guides: ['signals/utilities']
    },
    {
      name: 'ObservableLike',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: `type ObservableLike = {
  subscribe(observer: any, options?: any): unknown;
}`,
      members: [
        {
          name: 'subscribe',
          group: 'methods',
          signature: 'subscribe(observer: any, options?: any): unknown'
        }
      ],
      guides: ['signals/utilities']
    },
    {
      name: 'ObservedValue',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: 'type ObservedValue<Source extends ObservableLike>',
      guides: ['signals/utilities']
    },
    {
      name: 'EventName',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: 'type EventName<Target>',
      guides: ['signals/utilities']
    },
    {
      name: 'EventOf',
      kind: 'type',
      alsoFrom: 'signals/standalone',
      signature: 'type EventOf<Target, Type extends string>',
      guides: ['signals/utilities']
    },
    {
      name: 'InputSignalOptions',
      kind: 'type',
      signature: `type InputSignalOptions<ActualValue = unknown, IncomingValue = ActualValue> = SignalOptions<ActualValue> & {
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
          signature: 'watched?: (this: Signal.State<ActualValue> | Signal.Computed<ActualValue>) => void'
        },
        {
          name: 'unwatched',
          group: 'properties',
          signature: 'unwatched?: (this: Signal.State<ActualValue> | Signal.Computed<ActualValue>) => void'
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
