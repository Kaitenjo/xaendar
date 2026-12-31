/**
 * Throws an error in a microtask, where the page reports it as any uncaught one, so that what was going on goes on: for
 * the code of a user called between two steps that must both happen.
 *
 * @param error - The error.
 */
export function rethrowLater(error: unknown): void {
  queueMicrotask(() => {
    throw error;
  });
}
