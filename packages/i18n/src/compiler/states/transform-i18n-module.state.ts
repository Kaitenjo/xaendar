import type { ExtensionModuleResult, ExtensionModuleTransformFunction, ExtensionWarning } from '@xaendar/compiler/extension';
import MagicString from 'magic-string';
import { I18N_PACKAGE_NAME } from '../constants/i18n-package-name.constant';
import type { CodeMessageSite } from '../types/code-message-site.type';
import type { I18nRuntimeModeOptions } from '../types/i18n-runtime-mode-options.type';
import { readCatalogOptions } from '../utils/catalog-options/catalog-options.utils';
import { writeCodeLookup } from '../utils/code-lookup/code-lookup.utils';
import { findCodeMessages } from '../utils/code-messages/code-messages.utils';
import { writeCodeTranslation } from '../utils/code-translation/code-translation.utils';
import { findPseudoTranslation } from '../utils/pseudo/pseudo.utils';
import { checkTranslations, findTranslation, parseTranslation } from '../utils/translation-lookup/translation-lookup.utils';

/**
 * The function of the main entry giving the text of a message of code in the locale of the application.
 */
const LOOKUP = '_translate';

/**
 * The function of the main entry giving the form of a plural of code in the locale of the application.
 */
const CHOICE_LOOKUP = '_translateChoice';

/**
 * Writes the messages of a module as a catalog translates them (the `transformModule` function of the extension, which runs
 * for a build that gives the extension its options, see `I18nCatalogOptions`): each ``msg`…` `` or ``msg({ … })`…` `` of the
 * module becomes the template literal of its translation, the interpolations of the code written where the translation puts
 * them, so that the bundle holds the text of the language of the build and no runtime of `msg`, and each `msgPlural` a call
 * with the forms of its translation (see `writeCodeTranslation`).
 *
 * A module that does not mention `@xaendar/i18n` is left alone without being read, and so is one without `msg` or a catalog
 * (the source build). The `msg` of another module, or declared by the module itself, is not the one of the package and is
 * not touched: a name is the import when no function, block, `for` or `catch` of the module declares it again (`getDeclaredNames`,
 * a cheap read of the scopes). A message with no translation keeps its `msg`, which gives its text when the code runs, and
 * what `missing` says is done; a translation `checkTranslation` finds problems with fails the build, naming them all, as the
 * one of a template does. The import of `msg` stays where it is, which the bundler drops once nothing uses it.
 *
 * Without options, in a project that depends on the package alone, every module is left alone.
 * With `pseudo` each message is translated from its own text (see `toPseudoMessage`), whatever the catalog.
 *
 * With the options of a build holding every locale (`mode: 'runtime'`) the messages are checked against every catalog and
 * looked up while the page runs (see `lookUpMessages`).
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
  if (options === undefined || !code.includes(I18N_PACKAGE_NAME)) {
    return undefined;
  }

  const read = readCatalogOptions(options);
  const sites = findCodeMessages(code, fileName, typescript);
  if (read.mode === 'runtime') {
    return lookUpMessages(sites, code, fileName, read, report);
  }

  const { locale, catalog, missing, pseudo } = read;
  if (!catalog && !pseudo) {
    return undefined;
  }

  const result = new MagicString(code);
  let replaced = false;
  for (let i = 0; i < sites.length; i++) {
    const site = sites[i];
    const translation = pseudo ? findPseudoTranslation(site.message) : findTranslation(site.message, { locale, catalog: catalog!, missing }, 'code', report);
    if (translation !== undefined) {
      const { start, end } = site.span;
      // Where a statement starts with it, a `;` keeps the statement before from going on with the template literal or the call
      result.overwrite(start, end, `${site.startsStatement ? ';' : ''}${writeCodeTranslation(site, parseTranslation(site.message, translation, locale))}`);
      replaced = true;
    }
  }

  return replaced ? toResult(result, fileName) : undefined;
};

/**
 * Writes the messages of a module for a build holding every locale: each becomes the call looking its translation up in the
 * catalog of the `locale` signal (see `writeCodeLookup`), so that what reads it follows the locale. The import of the
 * function is written at the end of the module, where it changes the line of nothing.
 *
 * @param sites - The messages of the module.
 * @param code - The code of the module.
 * @param fileName - Its file.
 * @param options - The options of the build.
 * @param report - Reports a warning: a missing translation, and a message evaluated once, when the module is loaded.
 * @returns The new code and its map, `undefined` for a module without messages.
 * @throws If a message misses a translation with `missing: 'error'`, or a translation is not valid.
 */
function lookUpMessages(sites: readonly CodeMessageSite[], code: string, fileName: string, options: I18nRuntimeModeOptions, report: (warning: ExtensionWarning) => void): ExtensionModuleResult | undefined {
  if (!sites.length) {
    return undefined;
  }

  const imports = new Map<string, string>();
  const result = new MagicString(code);
  for (let i = 0; i < sites.length; i++) {
    const site = sites[i];
    const { message, span, runsAtLoad, callee } = site;
    checkTranslations(message, options, 'code', report);
    if (runsAtLoad) {
      const [name, example] = callee ? ['msgPlural', 'msgPlural(count, { … })'] : ['msg', 'msg`…`'];
      report({ message: `This ${name} is evaluated once, when its module is loaded: its text stays in the locale of that moment when the locale changes. Evaluate it where the text is read, in a function, a getter or a computed: const title = () => ${example}`, span });
    }

    const lookup = callee ? CHOICE_LOOKUP : LOOKUP;
    const name = imports.get(lookup) ?? findFreeName(lookup, code);
    imports.set(lookup, name);
    result.overwrite(span.start, span.end, `${callee && site.startsStatement ? ';' : ''}${writeCodeLookup(site, name, options.names)}`);
  }

  result.append(`\nimport { ${[...imports].map(([lookup, name]) => name === lookup ? name : `${lookup} as ${name}`).join(', ')} } from ${JSON.stringify(I18N_PACKAGE_NAME)};\n`);
  return toResult(result, fileName);
}

/**
 * Finds a name the module writes nowhere for a function of the package, so that nothing in it hides the import.
 *
 * @param name - The name of the function.
 * @param code - The code of the module.
 * @returns The name, with more `_` when the module writes it.
 */
function findFreeName(name: string, code: string): string {
  return code.includes(name) ? findFreeName(`_${name}`, code) : name;
}

/**
 * Gives the code of a module with its replacements, and its map from the code the extension was given.
 *
 * @param result - The code.
 * @param fileName - The file of the module.
 * @returns The new code and its map.
 */
function toResult(result: MagicString, fileName: string): ExtensionModuleResult {
  return { code: result.toString(), map: result.generateMap({ source: fileName, includeContent: true, hires: true }) };
}
