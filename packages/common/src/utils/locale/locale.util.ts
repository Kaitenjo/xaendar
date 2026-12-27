/**
 * The most preferences of an `Accept-Language` header {@link negotiateLocale} reads: a header is the client's to write.
 */
const MAX_PREFERENCES = 64;

/**
 * The languages with two codes, by the one a language is read as here: the old codes some clients still send (Hebrew, Indonesian,
 * Yiddish, Filipino) and the two of Norwegian, which most sites offer under either. A table, and not `Intl.Locale`, which tells `nb`
 * from `no` and would read each tag of a header the client writes.
 */
const LANGUAGE_ALIASES: ReadonlyMap<string, string> = /* @__PURE__ */ new Map([['iw', 'he'], ['in', 'id'], ['ji', 'yi'], ['tl', 'fil'], ['nb', 'no']]);

/**
 * Gives the language of a language tag: its first subtag, in lower case (`pt` for `pt-BR`), one for the languages with two codes.
 *
 * @param tag - The tag, in any case, with `-` or `_` between its subtags.
 * @returns The language.
 */
function languageOf(tag: string): string {
  const language = tag.split(/[-_]/, 1)[0].toLowerCase();
  return LANGUAGE_ALIASES.get(language) ?? language;
}

/**
 * Gives the script a language tag is read in: the one it names, else the one its language is written in there (`Hant` for `zh-TW`).
 *
 * @param tag - The tag, in any case, with `-` or `_` between its subtags.
 * @returns The script, `undefined` for what is no language tag.
 */
function scriptOf(tag: string): string | undefined {
  try {
    return new Intl.Locale(tag.replaceAll('_', '-')).maximize().script;
  } catch {
    return undefined;
  }
}

/**
 * Reads the quality of a preference of `Accept-Language`: its `q` parameter, from 0 to 1, `1` without one.
 *
 * @param parameters - The parameters after the tag, `;q=0.8`.
 * @returns The quality, `0` for a value that is no number from 0 to 1.
 */
function qualityOf(parameters: readonly string[]): number {
  const parameter = parameters.find(candidate => /^\s*q\s*=/i.test(candidate));
  if (parameter === undefined) {
    return 1;
  }

  const value = parameter.slice(parameter.indexOf('=') + 1).trim();
  return /^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(value) ? Number(value) : 0;
}

/**
 * Finds the locale a language tag asks for among the ones offered: the one written the same, in any case, else one of the same
 * language (`pt-PT` is served by `pt-BR`, `pt` by `pt-BR`, `pt-BR` by `pt`, `nb` by `no`). Among several of them it is the first
 * in the script the tag is read in, which its region tells when it names none (`zh-TW` and `zh-HK` are served by `zh-Hant` rather
 * than `zh-Hans`), else the first.
 *
 * @example
 * ```ts
 * matchLocale('it-IT', ['en', 'it']); // 'it'
 * matchLocale('zh-TW', ['en', 'zh-Hans', 'zh-Hant']); // 'zh-Hant'
 * matchLocale('fr', ['en', 'it']); // undefined
 * ```
 *
 * @param tag - The tag asked for, in any case, with `-` or `_` between its subtags.
 * @param locales - The locales offered.
 * @returns One of `locales`, `undefined` when none is of the language of the tag.
 */
export function matchLocale(tag: string, locales: readonly string[]): string | undefined {
  const lower = tag.toLowerCase().replaceAll('_', '-');
  const written = locales.find(locale => locale.toLowerCase() === lower);
  if (written !== undefined) {
    return written;
  }

  const language = languageOf(lower);
  const same = locales.filter(locale => languageOf(locale) === language);
  if (same.length < 2) {
    return same[0];
  }

  const script = scriptOf(lower);
  return same.find(locale => scriptOf(locale) === script) ?? same[0];
}

/**
 * Chooses the locale a client reads from its `Accept-Language` header, among the ones an application is built in: the
 * server redirecting `/` to the page of a language uses it.
 *
 * The preferences are read by their quality (`q`, from 0 to 1, `1` without one; `0` means "not acceptable"), the
 * highest first and, for the same quality, in the order they are written. The first preference that a locale answers
 * wins, as {@link matchLocale} finds it: the locale written the same (compared without case), else one of the same language,
 * whatever its region, in the same script when several are offered (`pt-PT` gets `pt-BR`, `zh-TW` gets `zh-Hant` rather than
 * `zh-Hans`, and `zh` when it is the only one). The wildcard `*` asks for the `fallback`. A header
 * that is missing, empty, not readable or that no locale answers gives the `fallback`; at most 64 preferences are read.
 *
 * @example
 * ```ts
 * negotiateLocale('it-IT,it;q=0.9,en;q=0.8', ['en', 'it'], 'en'); // 'it'
 * negotiateLocale('fr,de;q=0.5', ['en', 'it'], 'en'); // 'en'
 * ```
 *
 * @param header - The value of the `Accept-Language` header of the request, if any.
 * @param locales - The locales offered, as the application is built in them (`['en', 'it']`).
 * @param fallback - The locale to give when none is asked for, one of `locales`.
 * @returns One of `locales`: the one the client prefers, else the `fallback`.
 */
export function negotiateLocale(header: string | undefined, locales: readonly string[], fallback: string): string {
  const preferences = (header ?? '').split(',', MAX_PREFERENCES)
    .map((item, index) => {
      const [tag, ...parameters] = item.split(';');
      return { tag: tag.trim(), quality: qualityOf(parameters), index };
    })
    .filter(({ tag, quality }) => tag !== '' && quality > 0)
    .sort((a, b) => b.quality - a.quality || a.index - b.index);
  for (let i = 0; i < preferences.length; i++) {
    const { tag } = preferences[i];
    const locale = tag === '*' ? fallback : matchLocale(tag, locales);
    if (locale !== undefined) {
      return locale;
    }
  }

  return fallback;
}
