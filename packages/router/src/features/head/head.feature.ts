import type { Router } from '../../models/router/router.model';
import type { HeadContext, PageHead } from '../../types/page-head.type';
import type { RouterFeature } from '../../types/router-feature.type';
import { SERVER } from '../../utils/build-flags/build-flags.utils';

/**
 * Extends the router with the head of its pages.
 *
 * @param Base - The class of the router.
 * @returns The class writing it.
 */
function headed(Base: typeof Router): typeof Router {
  return class HeadedRouter extends Base {
    /**
     * The links and metas of `document.head` written for the page shown (see `_writeHead`).
     */
    private _head: ReadonlySet<Element> = new Set();

    /**
     * Writes the head `withHead` gives for the page shown: into the page on the server, else into the document, each
     * link or meta in place of the element of `document.head` with its key (the first one not taken by another), else
     * appended, the ones written for the page before and not given again removed. The element keeps the attributes
     * given only, as the server writes it; one already holding them is left as it is (the head of the server,
     * hydrated).
     *
     * @param path - The path shown.
     * @param title - The title its routes give, `undefined` for none.
     */
    protected override _writeHead(path: string, title: string | undefined): void {
      const head = this._options.head!({ path, params: this.params(), query: this.query(), preloaded: this.preloaded(), matches: this.matches(), title, error: this.error() });
      if (!head) {
        return;
      }

      const { lang, dir, links, meta } = head;
      if (SERVER && this._server) {
        if (lang !== undefined) {
          this._server.lang = lang;
        }

        if (dir !== undefined) {
          this._server.dir = dir;
        }

        if (links) {
          this._server.links = links;
        }

        if (meta) {
          this._server.meta = meta;
        }

        return;
      }

      if (lang !== undefined && document.documentElement.lang !== lang) {
        document.documentElement.lang = lang;
      }

      if (dir !== undefined && document.documentElement.dir !== dir) {
        document.documentElement.dir = dir;
      }

      const written = new Set<Element>();
      const claim = (tag: 'link' | 'meta', key: string, keyOf: (element: Element) => string | undefined, attributes: readonly (readonly [string, string | undefined])[]): void => {
        let element = Array.from(document.head.getElementsByTagName(tag)).find(candidate => !written.has(candidate) && keyOf(candidate) === key);
        if (!element) {
          element = document.createElement(tag);
          document.head.append(element);
        }

        // The element holds what the page gives and nothing else, as the server writes it: no type, sizes nor media left
        for (const { name } of Array.from(element.attributes)) {
          if (!attributes.some(([given, value]) => given === name && value !== undefined)) {
            element.removeAttribute(name);
          }
        }

        for (const [name, value] of attributes) {
          if (value !== undefined && element.getAttribute(name) !== value) {
            element.setAttribute(name, value);
          }
        }

        written.add(element);
      };

      for (const { rel, href, hreflang } of links ?? []) {
        claim('link', linkKey(rel, hreflang ?? null), linkKeyOf, [['rel', rel], ['href', href], ['hreflang', hreflang]]);
      }

      for (const { name, property, content } of meta ?? []) {
        const attributes: [string, string | undefined][] = name === undefined ? [['property', property ?? '']] : [['name', name]];
        // A meta of the page has a name or a property, `''` when it gives neither
        claim('meta', metaKey(name ?? null, property ?? '')!, metaKeyOf, [...attributes, ['content', content]]);
      }

      for (const element of this._head) {
        if (!written.has(element)) {
          element.remove();
        }
      }

      this._head = written;
    }
  };
}

/**
 * The key of a link: its relation and its language, compared without case as the browser does.
 *
 * @param rel - Its `rel`.
 * @param hreflang - Its `hreflang`, `null` without.
 * @returns The key.
 */
function linkKey(rel: string, hreflang: string | null): string {
  return `${rel.trim().toLowerCase()} ${hreflang?.trim().toLowerCase() ?? ''}`;
}

/**
 * The key of a `<link>` of the document.
 *
 * @param element - The element.
 * @returns Its key, `undefined` without `rel`.
 */
function linkKeyOf(element: Element): string | undefined {
  const rel = element.getAttribute('rel');
  return rel === null ? undefined : linkKey(rel, element.getAttribute('hreflang'));
}

/**
 * The key of a meta: its name, compared without case, else its property.
 *
 * @param name - Its `name`, `null` without.
 * @param property - Its `property`, `null` without.
 * @returns The key, `undefined` with neither (a `charset`, an `http-equiv`).
 */
function metaKey(name: string | null, property: string | null): string | undefined {
  if (name !== null) {
    return `name ${name.trim().toLowerCase()}`;
  }

  return property === null ? undefined : `property ${property.trim()}`;
}

/**
 * The key of a `<meta>` of the document.
 *
 * @param element - The element.
 * @returns Its key.
 */
function metaKeyOf(element: Element): string | undefined {
  return metaKey(element.getAttribute('name'), element.getAttribute('property'));
}

/**
 * Gives the head of each page: its language, its links (canonical, alternates) and its metas, written into
 * `document.head` after each navigation, and into the page on the server.
 *
 * @param head - Gives the head of the page shown, `undefined` to leave it as it is.
 * @returns The feature, for `provideRouter`.
 * @example
 * provideRouter(routes, withHead(({ path }) => ({ links: [{ rel: 'canonical', href: `https://example.com${path}` }] })));
 */
export function withHead(head: (context: HeadContext) => PageHead | undefined): RouterFeature {
  return { order: 1, extend: headed, options: { head } };
}
