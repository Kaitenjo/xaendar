/**
 * How a project speaks its languages:
 * - `build`: a build per language, with its messages in the bundle. Another language is another document;
 * - `runtime`: one build for every language, whose messages are loaded when their language is read. The language of a page
 *   changes in place.
 */
export type I18nMode = 'build' | 'runtime';
