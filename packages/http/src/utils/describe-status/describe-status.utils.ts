/**
 * Describes the status of a response out of 200-299: `HTTP 404 Not Found for /api/users/7`.
 *
 * @param response - The response, or the error holding its status.
 * @param address - What it answered for, left out when empty.
 * @returns The description.
 */
export function describeStatus({ status, statusText }: Pick<Response, 'status' | 'statusText'>, address: string): string {
  return `HTTP ${status}${statusText && ` ${statusText}`}${address && ` for ${address}`}`;
}
