import { getBasePath } from '@xaendar/common/node';

/**
 * Tells what to write when the page of an application rendered on the server and its files are below two paths: the server
 * answers the pages below the `<base href>` of `index.html` (`getBasePath`), while the page asks for its files below the
 * `base` of Vite, where the server then finds none.
 *
 * A relative `base` (`./`, or none) follows the `<base href>`, and the files of an absolute URL are on another host. A proxy
 * removing the folder before the server, which the build cannot see, makes both paths work: the warning names it.
 *
 * @param html - The `index.html` of the application.
 * @param base - The `base` of Vite, resolved.
 * @returns The warning, `undefined` when the two agree.
 */
export function describeBaseMismatch(html: string, base: string): string | undefined {
  if (!base.startsWith('/') || base.startsWith('//')) {
    return undefined;
  }

  const files = new URL(base, 'http://localhost').pathname;
  const pages = getBasePath(html);
  if (files === pages) {
    return undefined;
  }

  const fix = files === '/' ? `: set base: '${pages}' in vite.config.ts` : `, unless a proxy removes that path: write <base href="${files}" /> first in the <head> of index.html`;
  return `The server answers the pages below ${pages}, the <base href> of index.html, while they load their files below ${files}, the base of Vite, where it finds none${fix}, and give renderPage() and renderToStream() the same base`;
}
