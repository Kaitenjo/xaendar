import type { Router } from '../../models/router/router.model';
import type { HeadContext, PageHead } from '../../types/page-head.type';
import type { RouterFeature } from '../../types/router-feature.type';
import { SERVER } from '../../utils/build-flags/build-flags.utils';
import { writeJsonLd } from '../../utils/json-ld-script/json-ld-script.utils';
import { SITE_ORIGIN } from '../../utils/site-origin/site-origin.utils';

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
      // the origin given, else the one the project declares, else the one of the request on the server, of the
      // document in the browser
      const request = SERVER ? this._server?.request : undefined;
      const origin = this._options.headOrigin ?? SITE_ORIGIN ?? (request ? new URL(request.url).origin : this._origin);
      const head = this._options.head!({ path, params: this.params(), query: this.query(), preloaded: this.preloaded(), matches: this.matches(), title, error: this.error(), origin, url: origin + this.href(path) });
      if (!head) {
        return;
      }

      const { lang, dir, links, meta, jsonLd } = head;
      if (SERVER && this._server) {
        // The page already has the ones of its locale, which a null read from data leaves
        if (lang != null) {
          this._server.lang = lang;
        }

        if (dir != null) {
          this._server.dir = dir;
        }

        if (links) {
          this._server.links = links;
        }

        if (meta) {
          this._server.meta = meta;
        }

        if (jsonLd) {
          this._server.jsonLd = jsonLd;
        }

        return;
      }

      if (lang != null && document.documentElement.lang !== lang) {
        document.documentElement.lang = lang;
      }

      if (dir != null && document.documentElement.dir !== dir) {
        document.documentElement.dir = dir;
      }

      const written = new Set<Element>();
      const claim = (tag: 'link' | 'meta' | 'script', key: string, keyOf: (element: Element) => string | undefined, attributes: readonly (readonly [string, string | undefined])[], text?: string): void => {
        let element = Array.from(document.head.getElementsByTagName(tag)).find(candidate => !written.has(candidate) && keyOf(candidate) === key);
        const created = !element;
        element ??= document.createElement(tag);

        // The element holds what the page gives and nothing else, as the server writes it: no type, sizes nor media left
        for (const { name } of Array.from(element.attributes)) {
          if (!attributes.some(([given, value]) => given === name && value != null)) {
            element.removeAttribute(name);
          }
        }

        for (const [name, value] of attributes) {
          if (value != null && element.getAttribute(name) !== value) {
            element.setAttribute(name, value);
          }
        }

        if (text !== undefined && element.textContent !== text) {
          writeJsonLd(element, text);
        }

        // Connected once whole: a link starts loading as soon as it is in the document, without the crossorigin or integrity written after
        if (created) {
          document.head.append(element);
        }

        written.add(element);
      };

      // A link without `href`, a meta without `content`: data holding `null` all the same, left out as the server does
      for (const link of links ?? []) {
        if (link.href != null) {
          claim('link', linkKey(link.rel, link.hreflang ?? null, link.href), linkKeyOf, LINK_ATTRIBUTES.map(name => [name, link[name]]));
        }
      }

      for (const { name, property, content } of meta ?? []) {
        if (content == null) {
          continue;
        }

        const attributes: [string, string | undefined][] = name == null ? [['property', property ?? '']] : [['name', name]];
        // A meta of the page has a name or a property, `''` when it gives neither
        claim('meta', metaKey(name ?? null, property ?? '')!, metaKeyOf, [...attributes, ['content', content]]);
      }

      if (jsonLd) {
        for (const data of jsonLd) {
          // What JSON cannot write (undefined, a function) is left out; `<` escaped as the server writes it, so that its script is left as it is
          const json: string | undefined = JSON.stringify(data);
          if (json !== undefined) {
            claim('script', JSON_LD, jsonLdKeyOf, [['type', JSON_LD]], json.replaceAll('<', '\\u003c'));
          }
        }

        // the structured data of the document is the one of another page, the server's included
        for (const element of Array.from(document.head.getElementsByTagName('script'))) {
          if (!written.has(element) && jsonLdKeyOf(element)) {
            element.remove();
          }
        }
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
 * The attributes of a link, in the order they are written.
 */
const LINK_ATTRIBUTES = ['rel', 'href', 'hreflang', 'as', 'type', 'media', 'sizes', 'crossorigin', 'fetchpriority', 'imagesrcset', 'imagesizes', 'integrity', 'referrerpolicy', 'title'] as const;

/**
 * The relations a head holds several links of, told apart by their `href`.
 */
const REPEATED_RELS = /^(?:preload|modulepreload|prefetch|preconnect|dns-prefetch|stylesheet)$/;

/**
 * The type of a script holding JSON-LD.
 */
const JSON_LD = 'application/ld+json';

/**
 * The key of a link: its relation and its language, compared without case as the browser does, and its URL for a
 * relation a head holds several links of (a `preload` per resource).
 *
 * @param rel - Its `rel`.
 * @param hreflang - Its `hreflang`, `null` without.
 * @param href - Its `href`, `null` without.
 * @returns The key.
 */
function linkKey(rel: string, hreflang: string | null, href: string | null): string {
  const relation = rel.trim().toLowerCase();
  return `${relation} ${hreflang?.trim().toLowerCase() ?? ''}${REPEATED_RELS.test(relation) ? ` ${href}` : ''}`;
}

/**
 * The key of a `<script>` of the document holding JSON-LD.
 *
 * @param element - The element.
 * @returns Its key, `undefined` for any other script.
 */
function jsonLdKeyOf(element: Element): string | undefined {
  return element.getAttribute('type')?.trim().toLowerCase() === JSON_LD ? JSON_LD : undefined;
}

/**
 * The key of a `<link>` of the document.
 *
 * @param element - The element.
 * @returns Its key, `undefined` without `rel`.
 */
function linkKeyOf(element: Element): string | undefined {
  const rel = element.getAttribute('rel');
  return rel === null ? undefined : linkKey(rel, element.getAttribute('hreflang'), element.getAttribute('href'));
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
 * Gives the head of each page: its language, its links (canonical, alternates, preloads), its metas and its
 * structured data, written into `document.head` after each navigation, and into the page on the server.
 *
 * @param head - Gives the head of the page shown, `undefined` to leave it as it is.
 * @param options - The `origin` of the application (`https://example.com`), which the context gives back with the
 *   whole URL of the page. Without it they come from the document in the browser and from the request on the
 *   server, whose `Host` header the client writes and whose scheme is `http:` in the request the generated
 *   servers make, whatever the one of the site: give it wherever the pages are cached or indexed.
 * @returns The feature, for `provideRouter`.
 * @example
 * provideRouter(routes, withHead(({ url }) => ({ links: [{ rel: 'canonical', href: url }] }), { origin: 'https://example.com' }));
 */
export function withHead(head: (context: HeadContext) => PageHead | undefined, options?: { readonly origin?: string }): RouterFeature {
  return { order: 1, extend: headed, options: options?.origin === undefined ? { head } : { head, headOrigin: options.origin.replace(/\/+$/, '') } };
}
