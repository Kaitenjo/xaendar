/**
 * The key of the mark, on `globalThis`, the server rendering of the dev server sets: it evaluates the entry of the
 * server again once one of its modules changes, while the modules it does not evaluate again keep their state, the
 * providers given to the root by `provideRoot` of `@xaendar/di` among them, which are then replaced instead of throwing.
 *
 * N.B. Deliberate: a key shared through the registry of the symbols, so that `@xaendar/di` reads it without depending
 * on this package, which only the build loads.
 */
export const DEV_SERVER = Symbol.for('xaendar.devServer');
