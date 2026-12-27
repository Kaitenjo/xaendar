/*
 * The names of the methods `State`, `Computed` and `Watcher` call on each other. N.B. Deliberate: symbols of the module, not
 * names, since the proposal has the classes extended: a subclass declaring a method with one of those names, which
 * TypeScript cannot tell it as the declarations of the package hide them, would replace the one of the polyfill. They have
 * no description, which every application would load.
 */

/**
 * The method: a snapshot of the sources of a Computed, or of the Signals a Watcher watches.
 *
 * @internal
 */
export const GET_SOURCES = Symbol();

/**
 * The method: whether a Computed has sources, or a Watcher watches a Signal.
 *
 * @internal
 */
export const HAS_SOURCES = Symbol();

/**
 * The method: a snapshot of the sinks of a Signal.
 *
 * @internal
 */
export const GET_SINKS = Symbol();

/**
 * The method: whether a Signal has sinks.
 *
 * @internal
 */
export const HAS_SINKS = Symbol();

/**
 * The method: registers a Signal a Computed read as a source of it.
 *
 * @internal
 */
export const ADD_SOURCE = Symbol();

/**
 * The method: registers a Computed or a Watcher as a sink of a Signal.
 *
 * @internal
 */
export const ADD_SINK = Symbol();

/**
 * The method: removes a Computed or a Watcher from the sinks of a Signal.
 *
 * @internal
 */
export const REMOVE_SINK = Symbol();

/**
 * The method: the state of a Computed or of a Watcher.
 *
 * @internal
 */
export const GET_STATE = Symbol();

/**
 * The method: gives a state to a Computed or to a Watcher.
 *
 * @internal
 */
export const SET_STATE = Symbol();

/**
 * The method: whether a State changed value after a version.
 *
 * @internal
 */
export const CHANGED_SINCE = Symbol();

/**
 * The method: calls the callback of a Watcher.
 *
 * @internal
 */
export const NOTIFY = Symbol();
