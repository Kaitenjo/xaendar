import type { ExtensionDefinition, Span } from '@xaendar/compiler/extension';
import type { ProjectI18n } from '../../types/project-i18n.type';
import { findCatalogKey, readCatalogFile } from '../catalog-file/catalog-file.utils';
import { findTranslatingCatalog, readLocaleCatalogs } from '../locale-catalogs/locale-catalogs.utils';

/**
 * Finds where a message is in the catalogs of a project: the key of its id in the source catalog and, for each language, in
 * the file its translation comes from, else in the first one holding the id, each file once.
 *
 * @param id - The id of the message.
 * @param project - The internationalization of the project.
 * @param origin - The span of the template the definitions are requested from.
 * @returns The definitions, the source catalog first, none when no catalog holds the id.
 */
export function findMessageDefinitions(id: string, { source, locales }: ProjectI18n, origin: Span): ExtensionDefinition[] {
  const definitions = new Array<ExtensionDefinition>();
  const sourceCatalog = readCatalogFile(source);
  const texts = new Map<string, string>(sourceCatalog && [[source, sourceCatalog.text]]);
  for (const paths of Object.values(locales)) {
    const catalogs = readLocaleCatalogs(paths);
    const catalog = findTranslatingCatalog(catalogs, id) ?? catalogs.find(({ entries }) => entries.has(id));
    if (catalog) {
      texts.set(catalog.path, catalog.text);
    }
  }

  for (const [fileName, text] of texts) {
    const span = findCatalogKey(text, id);
    if (span) {
      definitions.push({ fileName, span, origin });
    }
  }

  return definitions;
}
