import type { ExtensionModuleTransformFunction } from '@xaendar/compiler/extension';
import MagicString from 'magic-string';
import { I18N_PACKAGE_NAME } from '../constants/i18n-package-name.constant';
import { readCatalogOptions } from '../utils/catalog-options/catalog-options.utils';
import { findCodeMessages } from '../utils/code-messages/code-messages.utils';
import { writeCodeTranslation } from '../utils/code-translation/code-translation.utils';
import { findTranslation, parseTranslation } from '../utils/translation-lookup/translation-lookup.utils';

/**
 * Writes the messages of a module as a catalog translates them (the `transformModule` function of the extension, which runs
 * for a build that gives the extension its options, see `I18nCatalogOptions`): each ``msg`…` `` or ``msg({ … })`…` `` of the
 * module becomes the template literal of its translation, the interpolations of the code written where the translation puts
 * them, so that the bundle holds the text of the language of the build and no runtime of `msg` (see `writeCodeTranslation`).
 *
 * A module that does not mention `@xaendar/i18n` is left alone without being read, and so is one without `msg` or a catalog
 * (the source build). The `msg` of another module, or declared by the module itself, is not the one of the package and is
 * not touched: a name is the import when no function, block, `for` or `catch` of the module declares it again (`getDeclaredNames`,
 * a cheap read of the scopes). A message with no translation keeps its `msg`, which gives its text when the code runs, and
 * what `missing` says is done; a translation `checkTranslation` finds problems with fails the build, naming them all, as the
 * one of a template does. The import of `msg` stays where it is, which the bundler drops once nothing uses it.
 *
 * The map of the module is the one `magic-string` writes for the replacements, from the code the extension was given.
 *
 * @param module - The code of the module and its file.
 * @param context - The options, TypeScript and how to report a warning.
 * @returns The new code and its map, `undefined` when nothing is replaced.
 * @throws If the options are not valid, `msg` is used otherwise than as a tag (see `extractCodeMessages`), a message misses its
 *   translation with `missing: 'error'`, or a translation is not valid (the error carries the span of the `msg`).
 */
export const transformI18nModule: ExtensionModuleTransformFunction = ({ code, fileName }, { options, typescript, report }) => {
  if (!code.includes(I18N_PACKAGE_NAME)) {
    return undefined;
  }

  const { locale, catalog, missing } = readCatalogOptions(options);

  const sites = findCodeMessages(code, fileName, typescript);
  if (!catalog) {
    return undefined;
  }

  const result = new MagicString(code);
  let replaced = false;
  for (let i = 0; i < sites.length; i++) {
    const site = sites[i];
    const translation = findTranslation(site.message, { locale, catalog, missing }, 'code', report);
    if (translation !== undefined) {
      const { start, end } = site.span;
      // Where a statement starts with it, a `;` keeps the statement before from going on with the template literal or the call
      result.overwrite(start, end, `${site.startsStatement ? ';' : ''}${writeCodeTranslation(site, parseTranslation(site.message, translation, locale))}`);
      replaced = true;
    }
  }

  return replaced ? { code: result.toString(), map: result.generateMap({ source: fileName, includeContent: true, hires: true }) } : undefined;
};
