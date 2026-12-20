/**
 * What a request answered with a status out of 200-299 throws (the error of an `httpResource`, of `HttpClient.json`):
 * its status, and the response, whose body tells more.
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
   * The URL of the response, redirections followed.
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
    super(`HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}${response.url ? ` for ${response.url}` : ''}`);
    this.name = 'HttpError';
    this.status = response.status;
    this.statusText = response.statusText;
    this.url = response.url;
    this.response = response;
  }
}
