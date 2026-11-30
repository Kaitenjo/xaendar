/**
 * The key the getter returned by `signal`, `computed`, `input` and `model` is called with to give its underlying
 * {@link Signal.State} or {@link Signal.Computed}, which it keeps in its closure, to the methods of their shared
 * prototypes (see `signal`).
 */
export const NODE = Symbol('node');
