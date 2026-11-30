/**
 * The key under which the getter returned by `computed(callback, { writable: true })` keeps its
 * {@link WritableComputedRun}, read by the methods of its shared prototype.
 */
export const WRITABLE_RUN = Symbol('writableRun');
