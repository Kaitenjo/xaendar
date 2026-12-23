/**
 * What `startI18n` gives the code of the locale once an application registers its catalogs, so that an application without
 * them bundles none of it.
 */
export type LocaleProject = {
  /**
   * Gives the locale of the project a tag asks for: the one written the same, else the first one of its language, else the
   * source locale.
   */
  readonly negotiate: (tag: string) => string;
  /**
   * Changes the locale, once its catalog is loaded (see `setLocale`): `undefined` goes back to the detected one.
   */
  readonly change: (tag: string | undefined) => Promise<void>;
};
