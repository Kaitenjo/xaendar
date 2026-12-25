/**
 * Writes a URL without its origin, for the `href` of a link or the `Location` of a response.
 *
 * A path starting with `//` (a page opened at `https://app.com//evil.com/x`, which a route of any path matches) would be
 * read as a host by whatever resolves it again: `/.` before it names the same page of the same origin.
 *
 * @param url - The URL.
 * @returns Its path, query and fragment (`/app/users/42?tab=posts`), which keeps the origin of any base it is resolved
 *   against.
 */
export function relativeHref({ pathname, search, hash }: URL): string {
  return `${pathname.startsWith('//') ? '/.' : ''}${pathname}${search}${hash}`;
}
