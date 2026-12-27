import type { ServerPage } from '../../types/server-page.type';
import { isShared, keepForVisitor } from '../shared-page/shared-page.utils';

/**
 * What a `Set-Cookie` tells of its cookie, as far as the server needs it.
 */
type ParsedCookie = {
  /**
   * The name of the cookie.
   */
  readonly name: string;
  /**
   * The cookie as a `Cookie` header holds it, `name=value`.
   */
  readonly pair: string;
  /**
   * The path it is sent to: its `Path`, else the folder of the URL that set it.
   */
  readonly path: string;
  /**
   * Whether its own `Path` gives it.
   */
  readonly rooted: boolean;
  /**
   * Its `Domain`, without the leading dot, empty for a cookie of the host that set it.
   */
  readonly domain: string;
  /**
   * Whether it is over, which removes the cookie.
   */
  readonly expired: boolean;
};

/**
 * Gives the `Cookie` header the browser would send with a request of a page: the one of the request of the page, with
 * the cookies its response sets by then (an answer of the API, a guard), which the browser has received by the time it
 * sends a request after them.
 *
 * @param page - The page.
 * @param pathname - The path of the request.
 * @returns The header, empty without cookies.
 */
export function cookiesFor(page: ServerPage, pathname: string): string {
  const cookie = page.request?.headers.get('cookie') ?? '';
  const set = setCookiesOf(page);
  if (!set.length) {
    return cookie;
  }

  let pairs = cookie.split(';').map(pair => pair.trim()).filter(pair => pair);
  const folder = folderOf(page);
  for (const line of set) {
    const { name, pair, path, expired } = parseCookie(line, folder);
    if (pathname === path || pathname.startsWith(path.endsWith('/') ? path : `${path}/`)) {
      pairs = pairs.filter(other => nameOf(other) !== name);
      if (!expired) {
        pairs.push(pair);
      }
    }
  }

  return pairs.join('; ');
}

/**
 * Adds the cookies a response sets to the ones the page sets, for the browser to keep them as if it had sent the request
 * itself: over a cookie of the same name, path and domain, with the path of the request written in one that names none,
 * which the browser would otherwise take from the URL of the page.
 *
 * Never on a page other visitors may receive, which would give them all the same cookie, nor once the headers of the
 * page have left. A page given one is of its visitor alone (see {@link keepForVisitor}).
 *
 * @param page - The page.
 * @param response - The response.
 * @param from - The URL that answered.
 * @param site - Whether the site answered. Of the answer of another host, only the cookies whose `Domain` covers the site
 *   are added, the others being of that host.
 * @param loaded - The origin the browser loads the page from, when the server knows it: else the one its request names,
 *   the browser refusing a cookie of another domain.
 * @returns Whether the page sets every cookie of the response.
 */
export function addCookies(page: ServerPage, response: Response, from: URL, site: boolean, loaded: string | undefined): boolean {
  if (page.sent || isShared(page)) {
    return false;
  }

  const host = site ? undefined : new URL(loaded ?? page.request!.url).hostname;
  const folder = folderOf(page);
  const given = response.headers.getSetCookie();
  let set = setCookiesOf(page);
  let added = 0;
  for (const line of given) {
    const { name, path, rooted, domain } = parseCookie(line, defaultPath(from.pathname));
    if (host !== undefined && (!domain || !`.${host}`.endsWith(`.${domain}`))) {
      continue;
    }

    set = set.filter(other => {
      const held = parseCookie(other, folder);
      return held.name !== name || held.path !== path || held.domain !== domain;
    });
    set.push(rooted ? line : `${line}; Path=${path}`);
    added++;
  }

  if (added) {
    // Under the name the entry gave it, if any
    const key = Object.keys(page.headers ?? {}).find(name => name.toLowerCase() === 'set-cookie') ?? 'set-cookie';
    page.headers = { ...page.headers, [key]: set };
    keepForVisitor(page, from.href);
  }

  return added === given.length;
}

/**
 * Gives the cookies the response of a page sets.
 *
 * @param page - The page.
 * @returns Its `Set-Cookie` headers.
 */
function setCookiesOf(page: ServerPage): string[] {
  const { headers } = page;
  for (const name in headers) {
    if (name.toLowerCase() === 'set-cookie') {
      return [headers[name]].flat();
    }
  }

  return [];
}

/**
 * Gives the folder of the URL of a page, the path of the cookies its response sets without naming one.
 *
 * @param page - The page.
 * @returns The path.
 */
function folderOf(page: ServerPage): string {
  return page.request ? defaultPath(new URL(page.request.url).pathname) : '/';
}

/**
 * Gives the path of a cookie whose `Set-Cookie` names none (RFC 6265, 5.1.4).
 *
 * @param pathname - The path of the URL that set it.
 * @returns The path up to its last `/`.
 */
function defaultPath(pathname: string): string {
  return pathname.slice(0, pathname.lastIndexOf('/')) || '/';
}

/**
 * Reads a `Set-Cookie` as a browser does (RFC 6265, 5.2): the last one of an attribute wins, `Max-Age` over `Expires`.
 *
 * @param line - The value of the header.
 * @param folder - The path of a cookie naming none.
 * @returns What it tells.
 */
function parseCookie(line: string, folder: string): ParsedCookie {
  const [pair, ...attributes] = line.split(';').map(part => part.trim());
  const read = new Map(attributes.map(attribute => {
    const name = nameOf(attribute);
    return [name.toLowerCase(), attribute.slice(name.length + 1).trim()];
  }));
  const path = read.get('path');
  const rooted = !!path?.startsWith('/');
  const age = read.get('max-age');
  return {
    name: nameOf(pair),
    pair,
    path: rooted ? path! : folder,
    rooted,
    domain: (read.get('domain') ?? '').replace(/^\./, '').toLowerCase(),
    expired: age ? Number(age) <= 0 : Date.parse(read.get('expires') ?? '') <= Date.now()
  };
}

/**
 * Gives the name of a `name=value`.
 *
 * @param pair - The text.
 * @returns What precedes its first `=`, the whole text without one.
 */
function nameOf(pair: string): string {
  return pair.split('=', 1)[0].trim();
}
