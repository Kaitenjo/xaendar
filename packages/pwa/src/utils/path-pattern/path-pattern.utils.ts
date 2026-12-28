/**
 * Encodes the segment of a path as the URL of a file holds it.
 *
 * @param segment - The segment, or several of them.
 * @returns The segment encoded.
 */
export function encodePath(segment: string): string {
  return encodeURI(segment).replace(/[?#]/g, encodeURIComponent);
}

/**
 * Turns the pattern of a path into the source of a regular expression matching the whole path, encoded and without the `/` it starts
 * and ends with: `*` (within a name too, `*.png`) and `:name` stand for one segment, `**` for any number of them, none included.
 *
 * @param pattern - The pattern: `auth/**`, `reports/:id/export`.
 * @returns The source of the regular expression.
 */
export function patternToRegExp(pattern: string): string {
  const segments = pattern.replace(/^\/|\/$/g, '').split('/');
  const last = segments.length - 1;
  let source = '';
  segments.forEach((segment, index) => {
    if (segment === '**') {
      // The separator before the last one is its own, so that `auth/**` matches `auth`
      source = index < last ? `${source}(?:[^/]+/)*` : index ? `${source.slice(0, -1)}(?:/.*)?` : '.*';
      return;
    }

    source += segment.startsWith(':') ? '[^/]+' : segment.split('*').map(text => encodePath(text).replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('[^/]*');
    if (index < last) {
      source += '/';
    }
  });
  return `^${source}$`;
}
