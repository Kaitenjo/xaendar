import type { ExtensionDiagnostic, ExtensionDiagnosticsContext } from '@xaendar/compiler/extension';
import type { I18nMessage } from '../types/i18n-message.type';
import type { LocaleCatalog } from '../types/locale-catalog.type';
import type { ProjectI18n } from '../types/project-i18n.type';
import { readCatalogFile } from '../utils/catalog-file/catalog-file.utils';
import { findTranslatingCatalog, readLocaleCatalogs } from '../utils/locale-catalogs/locale-catalogs.utils';
import { collectMessageSites } from '../utils/message-extraction/message-extraction.utils';
import { readProjectI18n } from '../utils/project-i18n/project-i18n.utils';
import { findTemplateMsg } from '../utils/template-msg/template-msg.utils';
import { checkTranslation } from '../utils/translation/translation.utils';

/**
 * What the editor shows about the messages of a template that compiles (`editor.diagnostics`), besides the errors of the
 * parser and the type-check:
 * - an error on each `msg` an expression reads, which marks the messages of the code (see `findTemplateMsg`);
 * - an error on each message sharing its id with a message of the template of another text or meaning, which `xd
 *   extract-i18n` refuses (the other templates of the project are not read: the editor must stay cheap, and the command
 *   finds the conflicts across the project);
 * - when the project has an `i18n` section, a warning on a message whose `@@id` the source catalog holds with another text,
 *   which its translations were made from: the catalog is out of date;
 * - for each language whose catalog files all exist and can be read: a problem on the message none of them translates, an error
 *   or a warning as `missing` of the section says (none for `ignore`);
 * - an error on a translation that is not valid (`checkTranslation`) with what is wrong with it, one for the languages sharing
 *   the file it comes from.
 *
 * The files are read once per change (see `readCatalogFile`, `readProjectI18n`), so that a template analyzed again costs
 * the check of its messages.
 *
 * @param context - The template.
 * @returns The problems.
 */
export function diagnoseI18n({ templatePath, ast, registry }: ExtensionDiagnosticsContext): ExtensionDiagnostic[] {
  const messages = collectMessageSites(ast, registry).map(({ message }) => message);
  const diagnostics = [...findTemplateMsg(ast, registry), ...findConflicts(messages)];
  const project = readProjectI18n(templatePath);
  if (project && messages.length) {
    diagnostics.push(...findOutOfDate(messages, project), ...findTranslationProblems(messages, project));
  }

  return diagnostics;
}

/**
 * Finds the messages sharing an id with an earlier message of another text or meaning.
 *
 * @param messages - The messages of the template.
 * @returns The errors.
 */
function findConflicts(messages: readonly I18nMessage[]): ExtensionDiagnostic[] {
  const first = new Map<string, I18nMessage>();
  const diagnostics = new Array<ExtensionDiagnostic>();
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];
    const previous = first.get(message.id);
    if (!previous) {
      first.set(message.id, message);
    } else if (previous.text !== message.text || previous.meaning !== message.meaning) {
      diagnostics.push({ span: message.span, severity: 'error', message: `The id "${message.id}" is also the one of another message of this template, "${previous.text}": two messages with another text or meaning need ids of their own, as xd extract-i18n requires` });
    }
  }

  return diagnostics;
}

/**
 * Finds the messages with an id of their own the source catalog holds with another text.
 *
 * @param messages - The messages of the template.
 * @param project - The internationalization of the project.
 * @returns The warnings.
 */
function findOutOfDate(messages: readonly I18nMessage[], project: ProjectI18n): ExtensionDiagnostic[] {
  const source = readCatalogFile(project.source);
  const diagnostics = new Array<ExtensionDiagnostic>();
  for (let i = 0; source && i < messages.length; i++) {
    const { id, text, span, explicitId } = messages[i];
    const catalogued = source.entries.get(id);
    if (explicitId && catalogued !== undefined && catalogued !== text) {
      diagnostics.push({ span, severity: 'warning', message: `The source catalog holds another text for the id "${id}": "${catalogued}". Another message of the project may use the id, or the catalog is out of date and so may be the translations: run xd extract-i18n` });
    }
  }

  return diagnostics;
}

/**
 * Finds the messages with no translation and the translations that are not valid, in the catalogs of the languages that can be
 * read, message by message.
 *
 * @param messages - The messages of the template.
 * @param project - The internationalization of the project.
 * @returns The problems.
 */
function findTranslationProblems(messages: readonly I18nMessage[], project: ProjectI18n): ExtensionDiagnostic[] {
  const languages = new Array<{ locale: string, catalogs: readonly LocaleCatalog[], complete: boolean }>();
  for (const [locale, paths] of Object.entries(project.locales)) {
    const catalogs = readLocaleCatalogs(paths);
    languages.push({ locale, catalogs, complete: catalogs.length === paths.length });
  }

  const diagnostics = new Array<ExtensionDiagnostic>();
  for (let i = 0; i < messages.length; i++) {
    const { id, text, span } = messages[i];
    const missing = new Array<string>();
    const checked = new Set<string>();
    for (let j = 0; j < languages.length; j++) {
      const { locale, catalogs, complete } = languages[j];
      const catalog = findTranslatingCatalog(catalogs, id);
      if (!catalog) {
        if (complete) {
          missing.push(locale);
        }

        continue;
      }

      if (checked.has(catalog.path)) {
        continue;
      }

      checked.add(catalog.path);
      const problems = checkTranslation(text, catalog.entries.get(id)!);
      for (let k = 0; k < problems.length; k++) {
        const { kind, message, column } = problems[k];
        diagnostics.push({ span, severity: 'error', message: `The translation of "${id}" in ${locale} is not valid (${kind}${column === undefined ? '' : `, column ${column}`}): ${message}` });
      }
    }

    if (missing.length && project.missing !== 'ignore') {
      diagnostics.push({ span, severity: project.missing, message: `No translation of "${id}" in ${missing.join(', ')}: ${text}` });
    }
  }

  return diagnostics;
}
