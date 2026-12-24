/**
 * The signals of Xaendar, by the module exporting them (`@xaendar/core/signals` exports the ones of `@xaendar/reactivity`
 * too, whose name the declaration files of a library may hold): the functions and the types that make a class member a signal, the ones
 * creating a signal and the signal types, resources included (a `resource()` is read as the signal of its value). The other
 * exports (`effect`, `watch`, `untracked`, `EffectOptions`, the query option types, `ResourceStatus`…) don't. The other packages
 * declare theirs (see `CompilerExtension.signalModules`).
 */
export const BUILTIN_SIGNAL_MODULES: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['@xaendar/core/signals', new Set(['signal', 'computed', 'resource', 'debounced', 'throttled', 'fromExternal', 'fromEvent', 'fromObservable', 'fromAsyncIterable', 'Signal', 'Computed', 'InputSignal', 'Aliased', 'SettableInputSignal', 'ModelSignal', 'QuerySignal', 'ReadonlySignal', 'WritableComputed', 'Resource', 'ReadonlyResource'])],
  ['@xaendar/reactivity', new Set(['signal', 'computed', 'resource', 'debounced', 'throttled', 'fromExternal', 'fromEvent', 'fromObservable', 'fromAsyncIterable', 'Signal', 'Computed', 'ReadonlySignal', 'WritableComputed', 'Resource', 'ReadonlyResource'])]
]);
