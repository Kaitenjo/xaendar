/**
 * The signals of core, by the module exporting them: the functions and the types that make a class member a signal, the ones
 * creating a signal and the signal types, resources included (a `resource()` is read as the signal of its value). The other
 * exports (`effect`, `untracked`, `EffectOptions`, the query option types, `ResourceStatus`…) don't. The other packages
 * declare theirs (see `CompilerExtension.signalModules`).
 */
export const BUILTIN_SIGNAL_MODULES: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['@xaendar/core/signals', new Set(['signal', 'computed', 'resource', 'Signal', 'Computed', 'InputSignal', 'Aliased', 'SettableInputSignal', 'ModelSignal', 'QuerySignal', 'ReadonlySignal', 'WritableComputed', 'Resource', 'ReadonlyResource'])]
]);
