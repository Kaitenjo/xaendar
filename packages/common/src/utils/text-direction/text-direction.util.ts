/**
 * The scripts written from right to left in use today: Arabic, Hebrew, Syriac, Thaana, N'Ko, Adlam, Hanifi Rohingya,
 * Mandaic and Samaritan.
 */
const RTL_SCRIPTS: ReadonlySet<string> = /* @__PURE__ */ new Set(['Arab', 'Hebr', 'Syrc', 'Thaa', 'Nkoo', 'Adlm', 'Rohg', 'Mand', 'Samr']);

/**
 * Gives the direction of the text of a language, which its script tells: the one the tag names, or the one the language
 * is written in, which its region may change (`Guru` for `pa`, `Arab` for `pa-PK`). The server and every browser give
 * the same answer.
 *
 * N.B. Deliberate: the direction `Intl.Locale` gives (`getTextInfo()`) is not read. Safari answers `ltr` for a language
 * it has no data of, as Dhivehi (`dv`), and the browsers without it would need this table anyway.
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
  return RTL_SCRIPTS.has(new Intl.Locale(tag).maximize().script!) ? 'rtl' : 'ltr';
}
