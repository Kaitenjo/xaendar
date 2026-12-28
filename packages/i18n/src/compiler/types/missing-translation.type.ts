/**
 * What a message without translation does: `'error'` fails the compilation, `'warning'` keeps the text of the source and
 * reports it, `'ignore'` keeps it silently.
 */
export type MissingTranslation = 'error' | 'warning' | 'ignore';
