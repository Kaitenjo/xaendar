/**
 * The key the getter returned by `writableComputed(callback)` is called with to give its
 * {@link WritableComputedRun}, which it keeps in its closure, to the methods of its shared prototype (see `signal`).
 */
export const WRITABLE_RUN = Symbol('writableRun');
