import type { I18nMessage } from '../../types/i18n-message.type';
import type { ProjectI18n } from '../../types/project-i18n.type';
import { readCatalogFile } from '../catalog-file/catalog-file.utils';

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
 * The translations are read from the catalog files (see `readCatalogFile`, cached by the time of the file): a language whose
 * file cannot be read is left out.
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
  const sections = [`**Message** \`${message.id}\`, ${KINDS[message.kind]}${message.attribute === undefined ? '' : ` \`${message.attribute}\``}${message.explicitId ? '' : ' (the id is the digest of its text)'}`, fence(message.text)];
  if (message.meaning !== undefined) {
    sections.push(`**Meaning**: ${message.meaning}`);
  }

  if (message.description !== undefined) {
    sections.push(`**Description**: ${message.description}`);
  }

  if (message.placeholders.length) {
    const rows = message.placeholders.map(placeholder => placeholder.kind === 'interpolation'
      ? `| \`{${placeholder.name}}\` | ${cell(placeholder.expression)} |`
      : `| \`${placeholder.empty ? `<${placeholder.name}/>` : `<${placeholder.name}>…</${placeholder.name}>`}\` | the element ${cell(`<${placeholder.tag}>`)} |`);
    sections.push(['**Placeholders**', '', '| Placeholder | Stands for |', '| --- | --- |', ...rows].join('\n'));
  }

  const translations = project && describeTranslations(message, project);
  if (translations) {
    sections.push(translations);
  }

  return sections.join('\n\n');
}

/**
 * Lists the translation of a message in each language of the project whose catalog can be read.
 *
 * @param message - The message.
 * @param project - The internationalization of the project.
 * @returns The markdown, `undefined` when no catalog can be read.
 */
function describeTranslations({ id }: I18nMessage, { locales }: ProjectI18n): string | undefined {
  const rows = new Array<string>();
  for (const [locale, path] of Object.entries(locales)) {
    const catalog = readCatalogFile(path);
    if (catalog) {
      const translation = catalog.entries.get(id);
      rows.push(`| \`${locale}\` | ${translation ? cell(translation) : '*no translation*'} |`);
    }
  }

  return rows.length ? ['**Translations**', '', '| Language | Translation |', '| --- | --- |', ...rows].join('\n') : undefined;
}

/**
 * Writes a text in a code block, long enough fence for the backticks the text holds.
 *
 * @param text - The text.
 * @returns The block.
 */
function fence(text: string): string {
  let ticks = '```';
  while (text.includes(ticks)) {
    ticks += '`';
  }

  return `${ticks}text\n${text}\n${ticks}`;
}

/**
 * Writes a text as the content of a cell of a table: in a code span, the bars not ending the cell.
 *
 * @param text - The text.
 * @returns The cell.
 */
function cell(text: string): string {
  return `\`${text.replaceAll('|', '\\|').replaceAll('\n', ' ')}\``;
}
