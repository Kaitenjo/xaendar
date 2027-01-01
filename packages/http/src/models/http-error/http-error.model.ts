import { describeStatus } from '../../utils/describe-status/describe-status.utils';

/**
 * What a request answered with a status out of 200-299 throws (the error of an `httpRequest()`, of `HttpClient.json`):
 * its status, its headers and its body, read already. Its message names the path of the URL alone.
 *
 * N.B. Deliberate: a template shows the message to whoever reads the page, which the server sends with the address it
 * reaches the API by (`withServerOrigin`), a host of its network, and a query may hold what is of the visitor. `url` holds
 * them for a log.
 *
 * @example
 * ```ts
 * const error = order.error();
 * if (error instanceof HttpError && error.status === 422) {
 *   return (error.body as Problem | undefined)?.title;
 * }
 * ```
 */
export class HttpError extends Error {
  /**
   * The status of the response.
   */
  public readonly status: number;
  /**
   * The text of the status.
   */
  public readonly statusText: string;
  /**
   * The URL of the response, redirections followed: on the server the address it reaches the API by, never to be shown.
   */
  public readonly url: string;
  /**
   * The headers of the response: `Retry-After`, the id of the request.
   */
  public readonly headers: Headers;
  /**
   * What the server answered, read already: the value of a JSON body, whatever its `Content-Type`, the text of any
   * other, `undefined` for an empty one or one that did not come whole. Nothing checks it: a server in front of the API
   * may answer in its place, with a page or with nothing, so read its fields with `?.`.
   */
  public readonly body: unknown;

  /**
   * Creates the error of a response.
   *
   * @param response - The response.
   * @param body - Its body, read: `undefined` without one.
   */
  constructor(response: Response, body: unknown) {
    super(describeStatus(response, response.url && new URL(response.url).pathname));
    this.name = 'HttpError';
    this.status = response.status;
    this.statusText = response.statusText;
    this.url = response.url;
    this.headers = response.headers;
    this.body = body;
  }
}
