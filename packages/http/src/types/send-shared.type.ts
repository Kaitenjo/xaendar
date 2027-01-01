/**
 * What tells a request that may be shared, by who reads its answer.
 */
export type SharedReading = {
  /**
   * Whether the caller reads the whole body, as `json()`, `text()` and `httpRequest()` do: it may receive the answer of
   * another request once its body is whole.
   */
  readonly whole?: boolean | undefined;
  /**
   * Whether the request only reads, whatever its method: a `POST` of `httpRequest()` is a query.
   */
  readonly reads?: boolean | undefined;
};

/**
 * Sends a request in place of `fetch`, sharing it with the equal ones (see `withSharedRequests`).
 */
export type SendShared = (request: Request, init: RequestInit & { readonly signal: AbortSignal }, reading: SharedReading) => Promise<Response>;
