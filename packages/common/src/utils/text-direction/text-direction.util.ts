/**
 * The languages written from right to left by default, which a runtime that cannot tell the direction of a locale
 * (`Intl.Locale.prototype.getTextInfo`) is asked about: Arabic, Hebrew, Persian, Urdu, Pashto, Sindhi, Yiddish,
 * Dhivehi, Kurdish and Central Kurdish.
 */
const RTL_LANGUAGES: ReadonlySet<string> = /* @__PURE__ */ new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'yi', 'dv', 'ku', 'ckb']);

/**
 * The scripts written from right to left: Arabic, Hebrew, Thaana, N'Ko and Syriac. A tag naming a script is read by it,
 * whatever its language (`ur-Latn` is left to right, `az-Arab` right to left).
 */
const RTL_SCRIPTS: ReadonlySet<string> = /* @__PURE__ */ new Set(['Arab', 'Hebr', 'Thaa', 'Nkoo', 'Syrc']);

/**
 * What `Intl.Locale` gives of the direction of the text of a locale, in the form of the runtime: a `getTextInfo()`
 * method (the standard one), or a `textInfo` property (the one of the first versions of V8).
 */
type LocaleTextInfo = {
  readonly getTextInfo?: () => { readonly direction?: string };
  readonly textInfo?: { readonly direction?: string };
};

/**
 * Gives the direction of the text of a language: what the runtime says (`Intl.Locale`, `getTextInfo()` or `textInfo`),
 * else what the script of the tag says, else whether its language is written from right to left (`ar`, `he`, `fa`, `ur`,
 * `ps`, `sd`, `yi`, `dv`, `ku`, `ckb`).
 *
 * @example
 * getTextDirection('ar-EG'); // 'rtl'
 * getTextDirection('pt-BR'); // 'ltr'
 *
 * @param tag - The language, a valid BCP 47 tag (`it`, `pt-BR`, `ar`).
 * @returns The value of the `dir` attribute of the `<html>` of a page in that language.
 * @throws A `RangeError` when the tag is not a valid language tag.
 */
export function getTextDirection(tag: string): 'ltr' | 'rtl' {
  const locale = new Intl.Locale(tag);
  const info = locale as unknown as LocaleTextInfo;
  const direction = info.getTextInfo?.().direction ?? info.textInfo?.direction;
  if (direction === 'ltr' || direction === 'rtl') {
    return direction;
  }

  if (locale.script !== undefined) {
    return RTL_SCRIPTS.has(locale.script) ? 'rtl' : 'ltr';
  }

  return RTL_LANGUAGES.has(locale.language) ? 'rtl' : 'ltr';
}
