/**
 * What created a signal: `signal()`, `computed()`, `writableComputed()` for `'writable'`, `@Property`, `@Model`,
 * `@Query`, `resource()`, or `new Signal.State()` and `new Signal.Computed()` for `'state'` and `'derived'`.
 */
export type SignalKind = 'signal' | 'computed' | 'writable' | 'input' | 'model' | 'query' | 'resource' | 'state' | 'derived';
