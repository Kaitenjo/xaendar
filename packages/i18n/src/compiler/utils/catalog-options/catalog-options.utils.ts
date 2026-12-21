import type { I18nCatalogOptions } from '../../types/i18n-catalog-options.type';

/**
 * The options the extension reads.
 */
const KNOWN = ['locale', 'catalog', 'missing'];

/**
 * What `missing` can be.
 */
const MISSING = ['error', 'warning', 'ignore'];

/**
 * An example of the options, which the errors give.
 */
const EXAMPLE = "{ locale: 'it', catalog: { 'home.title': 'Ciao' }, missing: 'warning' }";

/**
 * Checks the options of the extension for a compilation, which the compiler gives as they are written (`unknown`).
 *
 * @param options - What `CompileOptions.extensionOptions` holds for `@xaendar/i18n`.
 * @returns The options.
 * @throws If they are not an object with a valid `locale`, a `catalog` of texts and a `missing` of the ones allowed, or
 *   name an option the extension does not read.
 */
export function readCatalogOptions(options: unknown): I18nCatalogOptions {
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new Error(`The options of @xaendar/i18n are an object: write ${EXAMPLE}`);
  }

  const { locale, catalog, missing } = options as Record<string, unknown>;
  const unknown = Object.keys(options).find(key => !KNOWN.includes(key));
  if (unknown !== undefined) {
    throw new Error(`@xaendar/i18n reads no option "${unknown}": its options are ${KNOWN.join(', ')}, as in ${EXAMPLE}`);
  }

  if (typeof locale !== 'string' || !isLocale(locale)) {
    throw new Error(`The locale of @xaendar/i18n is a BCP 47 tag, a text such as 'it' or 'pt-BR': ${typeof locale === 'string' ? `"${locale}" is not one` : 'none is given'}, write ${EXAMPLE}`);
  }

  if (catalog !== undefined && (typeof catalog !== 'object' || catalog === null || Array.isArray(catalog))) {
    throw new Error(`The catalog of @xaendar/i18n is an object holding the translation of each message by its id: write ${EXAMPLE}`);
  }

  if (missing !== undefined && !MISSING.includes(missing as string)) {
    throw new Error(`The missing option of @xaendar/i18n is one of ${MISSING.map(value => `'${value}'`).join(', ')}, as in ${EXAMPLE}`);
  }

  return { locale, catalog: catalog as I18nCatalogOptions['catalog'], missing: missing as I18nCatalogOptions['missing'] };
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
