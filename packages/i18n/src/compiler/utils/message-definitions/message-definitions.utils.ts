import type { ExtensionDefinition, Span } from '@xaendar/compiler/extension';
import type { ProjectI18n } from '../../types/project-i18n.type';
import { findCatalogKey, readCatalogFile } from '../catalog-file/catalog-file.utils';

/**
 * Finds where a message is in the catalogs of a project: the key of its id in the source catalog and in the one of each
 * language, in the files that can be read and hold it.
 *
 * @param id - The id of the message.
 * @param project - The internationalization of the project.
 * @param origin - The span of the template the definitions are requested from.
 * @returns The definitions, the source catalog first, none when no catalog holds the id.
 */
export function findMessageDefinitions(id: string, { source, locales }: ProjectI18n, origin: Span): ExtensionDefinition[] {
  const definitions = new Array<ExtensionDefinition>();
  for (const path of [source, ...Object.values(locales)]) {
    const catalog = readCatalogFile(path);
    const key = catalog && findCatalogKey(catalog.text, id);
    if (key) {
      definitions.push({ fileName: path, span: key, origin });
    }
  }

  return definitions;
}
