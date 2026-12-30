import { cleanUrl, holdsUnsafeUrl, holdsUrls, isResourceUrlAttribute, isUnsafeUrl, isUntrustedResourceUrl, readUrlScheme } from '@xaendar/internals';
import { TrustedUrl } from '../../models/trusted-url/trusted-url';
import type { _UrlCheck } from '../../types/url-check.type';
import { DEV_MODE } from '../dev-mode/dev-mode.util';
import { SECURITY } from '../security/security.util';

/**
 * Checks the URL bound to an attribute opening or loading it (`href`, `action`…), as {@link _checkUrl} does.
 *
 * N.B. Deliberate, for the size of the bundles: nearly every attribute a template binds to a URL holds a single one and
 * loads no resource, so the compiler gives it this function or {@link _checkMediaUrl}, which link neither the reader of
 * the lists (`srcset`, `ping`) nor the check of the origins.
 *
 * @param name - The name of the attribute.
 * @param value - The value bound to it.
 * @returns The value, `null` for a URL left out.
 */
export function _checkLinkUrl(name: string, value: unknown): unknown {
  return checkSingleUrl(name, value, false);
}

/**
 * Checks the URL bound to an attribute showing it as an image, an audio, a video or their captions (`src`, `poster`, the
 * `href` of an SVG `<image>`), where every `data:` URL of one is safe (see {@link _checkLinkUrl}).
 *
 * @param name - The name of the attribute.
 * @param value - The value bound to it.
 * @returns The value, `null` for a URL left out.
 */
export function _checkMediaUrl(name: string, value: unknown): unknown {
  return checkSingleUrl(name, value, true);
}

/**
 * Checks the value bound to an attribute holding URLs (`href`, `src`, `srcset`, `ping`…), on the client and on the
 * server, as the `security` of the project asks (see `SECURITY`), whoever compiled the template, the project or one of
 * its libraries: the compiler only tells which attributes hold URLs.
 * - The `urls` of `security`: a URL running code (`javascript:`, `vbscript:`, a `data:` URL that is not a media, or an
 *   SVG image where it is opened rather than shown, see `holdsUnsafeUrl`) is written with a warning (`'warn'`), or left
 *   out (`'remove'`).
 * - The `resourceUrls` of `security`, for an attribute loading a resource into the page (the `src` of an `<iframe>`…):
 *   an absolute URL whose origin is not one of the `trustedOrigins` (see `isUntrustedResourceUrl`), the same way.
 *
 * Nothing is checked for an option `'off'`. The warning of a URL left out is logged in development only. `null`,
 * `undefined` and the booleans are no URL, and pass; a URL marked with `trustResourceUrl` passes both checks, one marked
 * with `trustUrl` the first one.
 *
 * The compiler gives it to the attributes holding a list of URLs or loading a resource, the others having a function of
 * their own (see {@link _checkLinkUrl}).
 *
 * @param name - The name of the attribute.
 * @param value - The value bound to it.
 * @param resource - Whether the attribute loads a resource into the page, whose origin is checked too.
 * @returns The value, `null` for a URL left out.
 */
export function _checkUrl(name: string, value: unknown, resource?: boolean): unknown {
  if (isNoUrl(value)) {
    return value;
  }

  const trusted = value instanceof TrustedUrl ? value : undefined;
  if (trusted?.resource) {
    return value;
  }

  const text = String(value);
  const { urls, resourceUrls } = SECURITY;
  if (urls !== 'off' && !trusted && holdsUnsafeUrl(name.toLowerCase(), text, resource) && reject(name, value, urls, 'urls') === null) {
    return null;
  }

  if (resource && resourceUrls !== 'off' && isUntrustedResourceUrl(text, SECURITY.trustedOrigins)) {
    return reject(name, value, resourceUrls, 'resourceUrls');
  }

  return value;
}

/**
 * Checks the value a `@HostAttribute` writes into an attribute of its element, as `_checkUrl` checks the ones of the
 * templates: an attribute holding URLs, and the origin of one loading a resource on the element.
 *
 * @param element - The element.
 * @param name - The name of the attribute.
 * @param value - The value the member gives.
 * @returns The value, `null` for a URL left out.
 */
export function checkHostUrl(element: Element, name: string, value: unknown): unknown {
  const lowerCase = name.toLowerCase();
  // The only element whose tag makes an attribute show its URL (see `showsUrl`)
  if (element.localName === 'image' && holdsUrls(lowerCase)) {
    return _checkMediaUrl(name, value);
  }

  const resource = isResourceUrlAttribute(element.localName, lowerCase);
  return resource || holdsUrls(lowerCase) ? _checkUrl(name, value, resource) : value;
}

/**
 * Checks the only URL an attribute holds, which loads no resource (see {@link _checkLinkUrl}).
 *
 * @param name - The name of the attribute.
 * @param value - The value bound to it.
 * @param shown - Whether the browser shows the URL as an image, an audio or a video.
 * @returns The value, `null` for a URL left out.
 */
function checkSingleUrl(name: string, value: unknown, shown: boolean): unknown {
  const { urls } = SECURITY;
  return urls === 'off' || isNoUrl(value) || value instanceof TrustedUrl || !isUnsafeUrl(String(value), shown) ? value : reject(name, value, urls, 'urls');
}

/**
 * Tells whether a value bound to an attribute holding URLs is none: `null`, `undefined` and the booleans.
 *
 * @param value - The value.
 * @returns `true` when it is no URL.
 */
function isNoUrl(value: unknown): boolean {
  return value === null || value === undefined || typeof value === 'boolean';
}

/**
 * Applies the check a URL failed: writes it with a warning (`'warn'`), a short one in a build for production, or leaves
 * it out (`'remove'`), with the warning in development only.
 *
 * @param name - The name of the attribute.
 * @param value - The value bound to it.
 * @param check - What to do with the URL.
 * @param option - The option of `security` asking for the check.
 * @returns The value for `'warn'`, `null` for `'remove'`.
 */
function reject(name: string, value: unknown, check: _UrlCheck, option: 'urls' | 'resourceUrls'): unknown {
  const written = check === 'warn';
  if (DEV_MODE) {
    console.warn(`Xaendar: the URL bound to ${name} ${describeProblem(String(value), option)}: ${written ? `it is written as it is. ${describeFix(option)}, or set "security": { "${option}": "remove" } in xaendar.json to leave it out.` : `${name} is left out, as "security": { "${option}": "remove" } in xaendar.json asks.`}`);
  } else if (written) {
    console.warn(`Xaendar: ${name}: URL failing the ${option} of security (${value})`);
  }

  return written ? value : null;
}

/**
 * Describes why a URL failed a check, for the warning in development.
 *
 * @param url - The URL.
 * @param option - The option of `security` asking for the check.
 * @returns What the URL does, written after `the URL bound to <name>`.
 */
function describeProblem(url: string, option: 'urls' | 'resourceUrls'): string {
  if (option === 'resourceUrls') {
    return `loads a resource from an origin the application does not trust (${url})`;
  }

  return readUrlScheme(cleanUrl(url)) === 'data' ? `is a data: URL that is not an image (SVG excluded), an audio or a video in base64 without parameters (${url})` : `runs code (${url})`;
}

/**
 * Describes what to do with a URL that failed a check, for the warning in development.
 *
 * @param option - The option of `security` asking for the check.
 * @returns What to do.
 */
function describeFix(option: 'urls' | 'resourceUrls'): string {
  return option === 'urls'
    ? 'Bind a URL of the application, or mark it with trustUrl() when the application trusts it'
    : 'Bind a URL of the application, add its origin to "trustedOrigins", or mark it with trustResourceUrl() when the application trusts it';
}
