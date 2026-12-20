import { HttpError } from '../../models/http-error/http-error.model';

/**
 * Reads the body of a response as JSON.
 *
 * @param response - The response.
 * @returns The value, `undefined` for an empty body.
 * @throws An {@link HttpError} for a status out of 200-299, a `SyntaxError` for a body that is not JSON.
 */
export async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) {
    throw new HttpError(response);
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
    throw new HttpError(response);
  }

  return response.text();
}
