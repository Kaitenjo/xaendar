/**
 * Gives the origin of an absolute `http:` or `https:` URL.
 *
 * @param url - The URL, `https://api.example.com` or a URL of that origin.
 * @param caller - The function given it, in the error.
 * @returns The origin.
 * @throws A `TypeError` for a relative URL or another scheme.
 */
export function originOf(url: string, caller: string): string {
  const parsed = URL.canParse(url) ? new URL(url) : undefined;
  if (parsed?.protocol !== 'http:' && parsed?.protocol !== 'https:') {
    throw new TypeError(`${caller}: "${url}" is not an http: or https: origin`);
  }

  return parsed.origin;
}
