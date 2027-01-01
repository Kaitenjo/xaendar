import { HttpError } from '../../models/http-error/http-error.model';

/**
 * Creates the error of a response whose status is out of 200-299, reading its body: the value of a JSON, whatever its
 * `Content-Type`, the text of any other.
 *
 * @param response - The response.
 * @returns The error, its `body` `undefined` when it is empty, and when it cannot be read: cut by the network, or read by
 *   an interceptor already. The status is then still worth more than the reason.
 * @throws What aborted the request while the body came.
 */
export async function readError(response: Response): Promise<HttpError> {
  let body: unknown;
  try {
    const text = await response.text();
    if (text !== '') {
      body = text;
      body = JSON.parse(text);
    }
  } catch (error) {
    // A SyntaxError leaves the text in place
    if (!(error instanceof SyntaxError || error instanceof TypeError)) {
      throw error;
    }
  }

  return new HttpError(response, body);
}

/**
 * Reads the body of a response as JSON.
 *
 * @param response - The response.
 * @returns The value, `undefined` for an empty body.
 * @throws An {@link HttpError} for a status out of 200-299, a `SyntaxError` for a body that is not JSON.
 */
export async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) {
    throw await readError(response);
  }

  const text = await response.text();
  return text === '' ? undefined : JSON.parse(text);
}

/**
 * Reads the body of a response as text.
 *
 * @param response - The response.
 * @returns The text.
 * @throws An {@link HttpError} for a status out of 200-299.
 */
export async function readText(response: Response): Promise<string> {
  if (!response.ok) {
    throw await readError(response);
  }

  return response.text();
}
