import { scanElements, type ScannedElement } from '@xaendar/common';
import { createHash } from 'node:crypto';

/**
 * A line break the HTML parser reads as `\n`.
 */
const LINE_BREAK = /\r\n?/g;

/**
 * The name {@link scanElements} gives the doctype of a page.
 */
const DOCTYPE = '!doctype';

/**
 * Writes the `Content-Security-Policy` of a project into a prerendered page, as a
 * `<meta http-equiv="Content-Security-Policy">` first in its `<head>`, so that it covers every element after it: after
 * a `<meta charset>` heading it, which the browser reads in the first 1024 bytes of the page only, and, in a page
 * without `<head>`, after its `<html>` or its doctype, before which the page would render in quirks mode (see
 * {@link findPolicyIndex}). The policy is the project's, extended by the hashes of the inline elements of the
 * page: `script-src` with the `'sha256-…'` of each inline `<script>` (the ones without `src`), `style-src` with the one
 * of each `<style>`, shadow roots included, and `script-src-elem` / `style-src-elem` too when the policy declares them,
 * since the browser then checks the elements against them only. A page thus needs no `'unsafe-inline'`, and no nonce, which a static file,
 * the same for every request, cannot carry. A directive the policy lacks is added with the sources of `default-src`,
 * or `'self'`, before the hashes; a page without inline elements of a kind leaves its directive as it is.
 *
 * @param html The prerendered page.
 * @param policy The `Content-Security-Policy` of the project.
 * @returns The page with its policy.
 */
export function writeContentSecurityPolicy(html: string, policy: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${escapeAttribute(addInlineHashes(policy, html))}">`;
  const index = findPolicyIndex(scanElements(html));
  return `${html.slice(0, index)}${meta}${html.slice(index)}`;
}

/**
 * Finds where the policy of a page goes: after its `<head>`, else its `<html>`, else its doctype, else first, and after
 * a `<meta charset>` following it, which the browser reads in the first 1024 bytes of the page only: a policy holding
 * many hashes before it would leave it out.
 *
 * @param elements The elements of the page (see {@link scanElements}).
 * @returns The index of the page where the policy goes.
 */
function findPolicyIndex(elements: readonly ScannedElement[]): number {
  let anchor = elements.findIndex(element => element.name === 'head');
  if (anchor === -1) {
    anchor = elements.findIndex(element => element.name === 'html');
  }

  if (anchor === -1) {
    anchor = elements.findIndex(element => element.name === DOCTYPE);
  }

  const next = elements[anchor + 1];
  if (next?.name === 'meta' && next.attributes.has('charset')) {
    return next.end;
  }

  return anchor === -1 ? 0 : elements[anchor].end;
}

/**
 * Adds to a policy the hashes of the inline `<script>` and `<style>` elements of a page (see
 * {@link writeContentSecurityPolicy}).
 *
 * @param policy The `Content-Security-Policy` of the project.
 * @param html The page.
 * @returns The policy allowing the inline elements of the page.
 */
export function addInlineHashes(policy: string, html: string): string {
  const scripts = new Set<string>();
  const styles = new Set<string>();
  for (const { name, attributes, text } of scanElements(html)) {
    if (name === 'style') {
      styles.add(hash(text!));
    } else if (name === 'script' && !attributes.has('src')) {
      // A src makes the script load its code instead of running its text
      scripts.add(hash(text!));
    }
  }

  const directives = policy.split(';').map(directive => directive.trim()).filter(directive => directive);
  addSources(directives, 'script-src', scripts);
  addSources(directives, 'style-src', styles);
  return directives.join('; ');
}

/**
 * Adds hashes to a directive of a policy, adding the directive when the policy lacks it, and to its `-elem` variant
 * when the policy declares it.
 *
 * @param directives The directives of the policy, changed in place.
 * @param name The name of the directive.
 * @param hashes The hashes to allow.
 */
function addSources(directives: string[], name: string, hashes: Set<string>): void {
  if (!hashes.size) {
    return;
  }

  const sources = Array.from(hashes, value => `'sha256-${value}'`).join(' ');
  // The browser checks the elements against the -elem directive when the policy declares it, ignoring the other one
  const elementIndex = directives.findIndex(directive => nameOf(directive) === `${name}-elem`);
  if (elementIndex !== -1) {
    directives[elementIndex] = `${directives[elementIndex]} ${sources}`;
  }

  const index = directives.findIndex(directive => nameOf(directive) === name);
  if (index === -1) {
    const fallback = directives.find(directive => nameOf(directive) === 'default-src');
    const base = fallback?.slice('default-src'.length).trim() || '\'self\'';
    directives.push(`${name} ${base} ${sources}`);
  } else {
    directives[index] = `${directives[index]} ${sources}`;
  }
}

/**
 * The name of a directive, lowercase.
 *
 * @param directive The directive, with its sources.
 * @returns Its name.
 */
function nameOf(directive: string): string {
  return directive.split(/\s/, 1)[0].toLowerCase();
}

/**
 * The base64 `sha256` of the text of an element, as a policy names it: the text the browser reads, whose parser turns
 * each line break (`\r\n`, a lone `\r`) into `\n` before anything else, so that a page written with the line breaks of
 * Windows gets the hashes the browser computes.
 *
 * @param text The text of the element.
 * @returns Its hash.
 */
function hash(text: string): string {
  return createHash('sha256').update(text.replace(LINE_BREAK, '\n'), 'utf8').digest('base64');
}

/**
 * Escapes a value written in a double-quoted attribute.
 *
 * @param value The value.
 * @returns The escaped value.
 */
function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}
