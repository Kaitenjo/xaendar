import { describeStatus } from '../../utils/describe-status/describe-status.utils';

/**
 * What a request answered with a status out of 200-299 throws (the error of an `httpResource`, of `HttpClient.json`):
 * its status, and the response, whose body tells more. Its message names the path of the URL alone.
 *
 * N.B. Deliberate: a template shows the message to whoever reads the page, which the server sends with the address it
 * reaches the API by (`withServerOrigin`), a host of its network, and a query may hold what is of the visitor. `url` holds
 * them for a log.
 *
 * @example
 * ```ts
 * if (user.error() instanceof HttpError && user.error().status === 404) { … }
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
   * The response, its body not read.
   */
  public readonly response: Response;

  /**
   * Creates the error of a response.
   *
   * @param response - The response.
   */
  constructor(response: Response) {
    super(describeStatus(response, response.url && new URL(response.url).pathname));
    this.name = 'HttpError';
    this.status = response.status;
    this.statusText = response.statusText;
    this.url = response.url;
    this.response = response;
  }
}
