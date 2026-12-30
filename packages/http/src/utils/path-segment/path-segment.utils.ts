/**
 * Writes a value as one segment of the path of a URL: encoded, so that a `/`, a `?` or a `#` it holds stays in the
 * segment, and refused when no encoding would keep it one. A URL drops the segments `.` and `..`, the latter with the one
 * before it, `encodeURIComponent()` leaving both as they are, and an empty one names the address above: a value written by
 * a user or in a link would have the request sent, with the cookies of whoever is looking, to another address of the API.
 *
 * @param value - The value, such as a parameter of a route, which comes decoded.
 * @returns The segment.
 * @throws A `TypeError` for an empty value, `.` and `..`: in the request of an `httpResource` it is in its `error()`, and
 *   nothing is sent.
 * @example
 * ```ts
 * readonly user = httpResource<User>(() => `api/users/${pathSegment(this.userId())}`, { owner: this });
 * ```
 */
export function pathSegment(value: string | number): string {
  if (value === '' || value === '.' || value === '..') {
    throw new TypeError(`pathSegment(): "${value}" is not a segment of a path, whose URL would lead to another address`);
  }

  return encodeURIComponent(value);
}
