import type { I18nBuildModeOptions } from '../../types/i18n-build-mode-options.type';
import type { I18nCatalogOptions } from '../../types/i18n-catalog-options.type';
import type { I18nRuntimeModeOptions } from '../../types/i18n-runtime-mode-options.type';
import type { MissingTranslation } from '../../types/missing-translation.type';

/**
 * The options the extension reads for a build in one locale.
 */
const KNOWN = ['locale', 'catalog', 'missing', 'pseudo'];

/**
 * The options the extension reads for a build holding every locale.
 */
const RUNTIME_KNOWN = ['mode', 'sourceLocale', 'catalogs', 'names', 'missing', 'pseudo'];

/**
 * What `missing` can be.
 */
const MISSING = ['error', 'warning', 'ignore'];

/**
 * An example of the options, which the errors give.
 */
const EXAMPLE = "{ locale: 'it', catalog: { 'home.title': 'Ciao' }, missing: 'warning' }";

/**
 * An example of the options of a build holding every locale, which the errors give.
 */
const RUNTIME_EXAMPLE = "{ mode: 'runtime', sourceLocale: 'en', catalogs: { it: { 'home.title': 'Ciao' } }, missing: 'warning' }";

/**
 * Checks the options of the extension for a compilation, which the compiler gives as they are written (`unknown`).
 *
 * @param options - What `CompileOptions.extensionOptions` holds for `@xaendar/i18n`.
 * @returns The options, `mode` telling which ones: with `pseudo` always the ones of a build in one locale, the source one.
 * @throws If they are not an object with a valid `locale`, a `catalog` of texts and a `missing` of the ones allowed, or
 *   with a `mode` of `'runtime'`, a valid `sourceLocale`, `catalogs` by locale and `names` by id, or name an option the
 *   extension does not read.
 */
export function readCatalogOptions(options: unknown): I18nCatalogOptions {
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new Error(`The options of @xaendar/i18n are an object: write ${EXAMPLE}`);
  }

  const { mode } = options as Record<string, unknown>;
  if (mode === undefined) {
    return readBuildOptions(options as Record<string, unknown>);
  }

  if (mode !== 'runtime') {
    throw new Error(`The mode of @xaendar/i18n is 'runtime', for a build holding every locale, as in ${RUNTIME_EXAMPLE}; leave it out for a build in one locale, ${EXAMPLE}`);
  }

  return readRuntimeOptions(options as Record<string, unknown>);
}

/**
 * Checks the options of a build in one locale.
 *
 * @param options - The options.
 * @returns The options.
 * @throws As {@link readCatalogOptions}.
 */
function readBuildOptions(options: Readonly<Record<string, unknown>>): I18nBuildModeOptions {
  const { locale, catalog, missing, pseudo } = options;
  assertKnown(options, KNOWN, EXAMPLE);
  assertLocale('locale', locale, EXAMPLE);
  if (catalog !== undefined && !isRecord(catalog)) {
    throw new Error(`The catalog of @xaendar/i18n is an object holding the translation of each message by its id: write ${EXAMPLE}`);
  }

  assertMissing(missing, EXAMPLE);
  assertPseudo(pseudo);
  return { locale, catalog: catalog as I18nBuildModeOptions['catalog'], missing, pseudo };
}

/**
 * Checks the options of a build holding every locale.
 *
 * @param options - The options.
 * @returns The options.
 * @throws As {@link readCatalogOptions}.
 */
function readRuntimeOptions(options: Readonly<Record<string, unknown>>): I18nCatalogOptions {
  const { sourceLocale, catalogs, names, missing, pseudo } = options;
  assertKnown(options, RUNTIME_KNOWN, RUNTIME_EXAMPLE);
  assertLocale('sourceLocale', sourceLocale, RUNTIME_EXAMPLE);
  if (catalogs !== undefined) {
    const locales = isRecord(catalogs) ? Object.keys(catalogs) : undefined;
    const invalid = locales?.find(locale => !isLocale(locale) || !isRecord((catalogs as Readonly<Record<string, unknown>>)[locale]));
    if (!locales || invalid !== undefined) {
      throw new Error(`The catalogs of @xaendar/i18n are an object holding, by locale, the translation of each message by its id${invalid === undefined ? '' : `, which the one of "${invalid}" is not`}: write ${RUNTIME_EXAMPLE}`);
    }
  }

  if (names !== undefined && !isRecord(names)) {
    throw new Error('The names of @xaendar/i18n are what nameMessages(catalogs) gives, the ones compileCatalog compiled the catalogs with');
  }

  assertMissing(missing, RUNTIME_EXAMPLE);
  assertPseudo(pseudo);
  if (pseudo) {
    return { locale: sourceLocale, pseudo };
  }

  return { mode: 'runtime', sourceLocale, catalogs: catalogs as I18nRuntimeModeOptions['catalogs'], names: names as I18nRuntimeModeOptions['names'], missing };
}

/**
 * Fails for an option the extension does not read, which is a typo.
 *
 * @param options - The options.
 * @param known - The names of the ones it reads.
 * @param example - An example of the options.
 * @throws If one is not among them.
 */
function assertKnown(options: Readonly<Record<string, unknown>>, known: readonly string[], example: string): void {
  const unknown = Object.keys(options).find(key => !known.includes(key));
  if (unknown !== undefined) {
    throw new Error(`@xaendar/i18n reads no option "${unknown}": its options are ${known.join(', ')}, as in ${example}`);
  }
}

/**
 * Fails for an option that is not a locale.
 *
 * @param name - The name of the option.
 * @param locale - Its value.
 * @param example - An example of the options.
 * @throws If it is not a BCP 47 tag.
 */
function assertLocale(name: string, locale: unknown, example: string): asserts locale is string {
  if (typeof locale !== 'string' || !isLocale(locale)) {
    throw new Error(`The ${name} of @xaendar/i18n is a BCP 47 tag, a text such as 'it' or 'pt-BR': ${typeof locale === 'string' ? `"${locale}" is not one` : 'none is given'}, write ${example}`);
  }
}

/**
 * Fails for a `pseudo` that is neither `true` nor `false`.
 *
 * @param pseudo - The value of the option.
 * @throws If it is given and is something else.
 */
function assertPseudo(pseudo: unknown): asserts pseudo is boolean | undefined {
  if (pseudo !== undefined && typeof pseudo !== 'boolean') {
    throw new Error('The pseudo of @xaendar/i18n is true, to show every message accented and between brackets, or false');
  }
}

/**
 * Fails for a `missing` that is not one of the ones allowed.
 *
 * @param missing - The value of the option.
 * @param example - An example of the options.
 * @throws If it is given and not one of them.
 */
function assertMissing(missing: unknown, example: string): asserts missing is MissingTranslation | undefined {
  if (missing !== undefined && !MISSING.includes(missing as string)) {
    throw new Error(`The missing option of @xaendar/i18n is one of ${MISSING.map(value => `'${value}'`).join(', ')}, as in ${example}`);
  }
}

/**
 * Tells whether a value is an object holding others by name.
 *
 * @param value - The value.
 * @returns `true` for an object that is no array.
 */
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Tells whether a text is a locale the runtime knows.
 *
 * @param text - The text.
 * @returns `true` for a BCP 47 tag.
 */
function isLocale(text: string): boolean {
  try {
    return Intl.getCanonicalLocales(text).length === 1;
  } catch {
    return false;
  }
}
