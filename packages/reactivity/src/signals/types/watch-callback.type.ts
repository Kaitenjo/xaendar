import type { NoArgsVoidFunction } from '@xaendar/types';

/**
 * What `watch` calls with each new value, untracked.
 *
 * @template Value - The type of the value watched.
 * @template Previous - The type of the previous value.
 * @param value - The value.
 * @param previous - The previous one, `undefined` at the run `immediate` asks for.
 * @param onCleanup - Takes a function called before the next run, and once the watch stops.
 */
export type WatchCallback<Value, Previous = Value> = (value: Value, previous: Previous, onCleanup: (cleanup: NoArgsVoidFunction) => void) => void;
