import { escapeMarkdown, toCodeBlock, toCodeSpan } from '@xaendar/internals';
import type { I18nMessage } from '../../types/i18n-message.type';
import type { ProjectI18n } from '../../types/project-i18n.type';
import { findTranslatingCatalog, readLocaleCatalogs } from '../locale-catalogs/locale-catalogs.utils';

/**
 * What each kind of message is, as the hover says it.
 */
const KINDS: Readonly<Record<I18nMessage['kind'], string>> = {
  text: 'the content of an element',
  attribute: 'an attribute',
  plural: 'a plural',
  select: 'a select',
  code: 'a message of code'
};

/**
 * Describes a message in markdown, for the hover: its id, its text in the format of the catalogs, its meaning and its
 * description, the placeholders it holds and, when the project translates its messages, the translation of each language.
 * The translations are read from the catalog files (see `readCatalogFile`, cached by the time of the file): a language with no
 * translation and a file that cannot be read is left out.
 *
 * @example
 * describeMessage(message, project);
 * // **Message** `home.title`, the content of an element
 * //
 * // ```text
 * // Hello, {user_name}!
 * // ```
 *
 * @param message - The message.
 * @param project - The internationalization of the project, `undefined` when it has no `i18n` section.
 * @returns The markdown.
 */
export function describeMessage(message: I18nMessage, project: ProjectI18n | undefined): string {
  const sections = [`**Message** ${toCodeSpan(message.id)}, ${KINDS[message.kind]}${message.attribute === undefined ? '' : ` ${toCodeSpan(message.attribute)}`}${message.explicitId ? '' : ' (the id is the digest of its text)'}`, toCodeBlock(message.text, 'text')];
  if (message.meaning !== undefined) {
    sections.push(`**Meaning**: ${escapeMarkdown(message.meaning)}`);
  }

  if (message.description !== undefined) {
    sections.push(`**Description**: ${escapeMarkdown(message.description)}`);
  }

  if (message.placeholders.length) {
    const rows = message.placeholders.map(placeholder => placeholder.kind === 'interpolation'
      ? `| ${cell(`{${placeholder.name}}`)} | ${cell(placeholder.expression)} |`
      : `| ${cell(placeholder.empty ? `<${placeholder.name}/>` : `<${placeholder.name}>…</${placeholder.name}>`)} | the element ${cell(`<${placeholder.tag}>`)} |`);
    sections.push(['**Placeholders**', '', '| Placeholder | Stands for |', '| --- | --- |', ...rows].join('\n'));
  }

  const translations = project && describeTranslations(message, project);
  if (translations) {
    sections.push(translations);
  }

  return sections.join('\n\n');
}

/**
 * Lists the translation of a message in each language of the project. A language with none is left out when one of its
 * catalogs cannot be read, which may hold it.
 *
 * @param message - The message.
 * @param project - The internationalization of the project.
 * @returns The markdown, `undefined` when there is no language to tell about.
 */
function describeTranslations({ id }: I18nMessage, { locales }: ProjectI18n): string | undefined {
  const rows = new Array<string>();
  for (const [locale, paths] of Object.entries(locales)) {
    const catalogs = readLocaleCatalogs(paths);
    const translation = findTranslatingCatalog(catalogs, id)?.entries.get(id);
    if (translation || catalogs.length === paths.length) {
      rows.push(`| ${cell(locale)} | ${translation ? cell(translation) : '*no translation*'} |`);
    }
  }

  return rows.length ? ['**Translations**', '', '| Language | Translation |', '| --- | --- |', ...rows].join('\n') : undefined;
}

/**
 * Writes a text as the content of a cell of a table: in a code span (see `toCodeSpan`) no bar of the text ends, so that a
 * translation, which others write, is never read as markdown.
 *
 * A bar is one of the text after an odd number of backslashes: after a lone one of the text, which no valid translation
 * writes before a bar, two are added, and one more is shown.
 *
 * @param text - The text.
 * @returns The cell.
 */
function cell(text: string): string {
  return toCodeSpan(text).replace(/(?<!\\)\\*\|/g, bar => `${bar.length % 2 ? '\\' : '\\\\'}${bar}`);
}
