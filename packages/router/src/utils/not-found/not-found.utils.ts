/**
 * The error telling that what a route shows does not exist (the user of `/users/42`): thrown by a guard or a preload
 * through `notFound()`, shown by the `errorComponent` of the route, which tells it with `isNotFound(router.error())`.
 */
export class NotFoundError extends Error {
  public override readonly name = 'NotFoundError';
}

/**
 * Makes the error to throw from a guard or a preload when what the route shows does not exist.
 *
 * @param message - What does not exist.
 * @returns The error.
 *
 * @example
 * ```ts
 * preload: {
 *   user: async ({ params, inject }) => {
 *     const user = await inject(UsersApi).find(params['id']);
 *     if (!user) throw notFound(`No user ${params['id']}`);
 *     return user;
 *   }
 * }
 * ```
 */
export function notFound(message = 'Not found'): NotFoundError {
  return new NotFoundError(message);
}

/**
 * Tells whether an error is the one of `notFound()`.
 *
 * @param error - The error, as `router.error()` gives it.
 * @returns Whether it is.
 */
export function isNotFound(error: unknown): error is NotFoundError {
  return error instanceof NotFoundError;
}
