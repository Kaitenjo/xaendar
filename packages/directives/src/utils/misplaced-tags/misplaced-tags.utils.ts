import type { HtmlSanitizeReport } from '../../types/html-sanitize-report.type';
import type { HtmlSanitizerOptions } from '../../types/html-sanitizer-options.type';
import { keepsElement } from '../html-sanitizer/html-sanitizer.utils';

/**
 * The tags already told by {@link warnMisplacedTags}, each with the element and the component it was written in.
 */
const told = new Set<string>();

/**
 * Warns, in development, of the tags the sanitizer took out of an HTML because the element filled cannot hold them (a
 * `p` in a `p`, an `li` in a `div`), which look like text that lost its lines: once for each tag, element and component. The ones
 * removed for safety are told by the `sanitized` event alone, since the HTML of a user may hold any.
 *
 * @param element - The element filled.
 * @param report - What the sanitizer removed: a tag its options keep was removed for its place.
 * @param options - The options it was sanitized with.
 */
export function warnMisplacedTags(element: Element, { removedElements }: HtmlSanitizeReport, options: HtmlSanitizerOptions | undefined): void {
  const root = element.getRootNode();
  const place = `<${element.localName}>${root instanceof ShadowRoot ? ` of <${root.host.localName}>` : ''}`;
  const tags = removedElements.filter(name => keepsElement(name, options) && !told.has(`${place} ${name}`));
  if (tags.length) {
    tags.forEach(name => told.add(`${place} ${name}`));
    console.warn(`Xaendar: @@innerHtml on the ${place} wrote its HTML without the tags ${tags.map(name => `<${name}>`).join(', ')}, which that element cannot hold: apply it to a <div> for blocks, a <ul> for an <li> without its list, a <tbody> for a <tr> without its table`);
  }
}
