/**
 * The signals of Xaendar, by the module exporting them: the functions and the types that make a class member a signal, the
 * ones creating a signal and the signal types of `@xaendar/reactivity`, resources included (a `resource()` is read as the
 * signal of its value), and the types of the inputs, of the models and of the queries of `@xaendar/core`. The other exports
 * (`effect`, `watch`, `untracked`, `EffectOptions`, the query option types, `ResourceStatus`…) don't. The other packages
 * declare theirs (see `CompilerExtension.signalModules`).
 */
export const BUILTIN_SIGNAL_MODULES: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['@xaendar/core', new Set(['InputSignal', 'Aliased', 'SettableInputSignal', 'ModelSignal', 'QuerySignal'])],
  ['@xaendar/reactivity', new Set(['signal', 'computed', 'writableComputed', 'resource', 'debounced', 'throttled', 'fromExternal', 'fromEvent', 'fromObservable', 'fromAsyncIterable', 'Signal', 'Computed', 'ReadonlySignal', 'WritableComputed', 'Resource', 'ReadonlyResource'])]
]);
