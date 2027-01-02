import { holdsUnsafeUrl, holdsUrlList, holdsUrls, isResourceUrlAttribute, isUnsafeUrl, isUntrustedResourceUrl, readUrlOrigin, showsUrl, type ExtensionWarning } from '@xaendar/compiler/extension';
import type { I18nBuildModeOptions } from '../../types/i18n-build-mode-options.type';
import type { I18nMessage } from '../../types/i18n-message.type';
import type { I18nRuntimeModeOptions } from '../../types/i18n-runtime-mode-options.type';
import type { MessageNode } from '../../types/message-node.type';
import { parseMessage } from '../message-parser/message-parser.utils';
import { checkTranslation } from '../translation/translation.utils';

/**
 * What a message is written in: the text of a template, or the code of a module.
 */
type MessageOrigin = 'template' | 'code';

/**
 * Finds the translation of a message in the catalog of a build, and tells what to do about a message with none.
 *
 * A translation is found with `Object.hasOwn`, whatever the id; a value that is no text is an error. A message with no
 * entry, or an empty one, follows `missing`: `'ignore'` leaves it, `'warning'` reports it and `'error'` fails; in the two
 * first its text stays the one of its origin.
 *
 * @param message - The message.
 * @param options - The options of the build: its catalog, which must be given, its locale and what to do with a missing one.
 * @param origin - Where the message is written.
 * @param report - Reports a warning, with the span of the message.
 * @returns The translation, `undefined` when there is none to apply.
 * @throws If the entry of the message is not a text, or it is missing and `missing` is `'error'` (the span of the message is the cause).
 */
export function findTranslation(message: I18nMessage, options: Required<Pick<I18nBuildModeOptions, 'catalog'>> & Pick<I18nBuildModeOptions, 'locale' | 'missing'>, origin: MessageOrigin, report: (warning: ExtensionWarning) => void): string | undefined {
  const { locale, catalog, missing = 'warning' } = options;
  const translation: unknown = Object.hasOwn(catalog, message.id) ? catalog[message.id] : undefined;
  if (translation !== undefined && typeof translation !== 'string') {
    throw new Error(`The translation of the message "${message.id}" is a text in the catalog of "${locale}": write it as one, "${message.id}": "${message.text}"`, { cause: message.span });
  }

  if (translation) {
    return translation;
  }

  if (missing !== 'ignore') {
    const text = `No translation of the message "${message.id}" in the catalog of "${locale}": ${missing === 'error' ? '' : `its text stays the one of the ${origin}. `}Add "${message.id}": "${message.text}" to it, translated`;
    if (missing === 'error') {
      throw new Error(text, { cause: message.span });
    }

    report({ message: text, span: message.span });
  }

  return undefined;
}

/**
 * Checks the translation of a message against its source and reads it.
 *
 * @param message - The message.
 * @param translation - Its translation, in the format of the catalogs.
 * @param locale - The locale of the catalog.
 * @param tagName - The tag name of the element whose attribute the message is, if it is one.
 * @returns The parts of the translation.
 * @throws If the translation is not valid, naming every problem, or gives an attribute a URL the message does not (see
 *   {@link isUnsafeTranslatedUrl}): the span of the message is the cause.
 */
export function parseTranslation(message: I18nMessage, translation: string, locale: string, tagName?: string): readonly MessageNode[] {
  const problems = checkTranslation(message.text, translation);
  if (problems.length) {
    const list = problems.map(({ message: problem, column }) => `- ${problem}${column === undefined ? '' : ` (column ${column})`}`).join('\n');
    throw new Error(`The translation of the message "${message.id}" in the catalog of "${locale}" is not valid:\n${list}\nThe message is: ${message.text}\nIts translation is: ${translation}`, { cause: message.span });
  }

  const parts = parseMessage(translation, message.id);
  // An attribute holding values holds no URL (see `takeI18n`)
  if (tagName !== undefined && !message.placeholders.length && isUnsafeTranslatedUrl(tagName.toLowerCase(), message.attribute!.toLowerCase(), readText(parseMessage(message.text)), readText(parts))) {
    throw new Error(`The translation of the message "${message.id}" in the catalog of "${locale}" gives the attribute ${message.attribute} of <${tagName}> a URL running code, or loading a resource from an origin the message does not: ${translation}`, { cause: message.span });
  }

  return parts;
}

/**
 * Tells whether the translation of an attribute writes a URL its message has nothing of: one running code
 * (`javascript:`; an SVG image as a `data:` URL too, but where it is shown as an image), or, for an attribute loading a
 * resource into the page (the `src` of an `<iframe>`), one of another origin than the message. A catalog comes back from
 * the translators: a build in one language writes its texts as the template does its own, which no check reads.
 *
 * @param tagName - The tag name of the element, lowercase.
 * @param name - The name of the attribute, lowercase.
 * @param source - The value the template writes.
 * @param value - Its translation.
 * @returns `true` for a URL to refuse.
 */
function isUnsafeTranslatedUrl(tagName: string, name: string, source: string, value: string): boolean {
  if (value === source) {
    return false;
  }

  if (!isResourceUrlAttribute(tagName, name)) {
    // Asked with the element, which alone tells the `href` of an SVG image from the one of a link
    return showsUrl(tagName, name) && !holdsUrlList(name) ? isUnsafeUrl(value, true) : holdsUrls(name) && holdsUnsafeUrl(name, value);
  }

  const origin = readUrlOrigin(source.startsWith('//') ? `https:${source}` : source);
  return isUntrustedResourceUrl(value, origin === 'null' ? [] : [origin]);
}

/**
 * Reads the text of a static attribute, whose message holds no placeholder.
 *
 * @param parts - The parts of the message.
 * @returns The text.
 */
export function readText(parts: readonly MessageNode[]): string {
  return parts.map(part => (part as { value: string }).value).join('');
}

/**
 * Checks the translations of a message in every catalog of a build holding every locale: each one is found and read as a
 * build in its locale does, so that one that is missing or not valid is told by the build, not by a page.
 *
 * @param message - The message.
 * @param options - The options of the build: its catalogs, if any, and what to do with a missing translation.
 * @param origin - Where the message is written.
 * @param report - Reports a warning, with the span of the message.
 * @param tagName - The tag name of the element whose attribute the message is, if it is one.
 * @returns The parts of each translation there is.
 * @throws As {@link findTranslation} and {@link parseTranslation}, naming the locale.
 */
export function checkTranslations(message: I18nMessage, { catalogs = {}, missing }: Pick<I18nRuntimeModeOptions, 'catalogs' | 'missing'>, origin: MessageOrigin, report: (warning: ExtensionWarning) => void, tagName?: string): Array<readonly MessageNode[]> {
  const translations = new Array<readonly MessageNode[]>();
  for (const [locale, catalog] of Object.entries(catalogs)) {
    const translation = findTranslation(message, { locale, catalog, missing }, origin, report);
    if (translation !== undefined) {
      translations.push(parseTranslation(message, translation, locale, tagName));
    }
  }

  return translations;
}
