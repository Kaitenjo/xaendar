import type { MsgOptions } from '../../types/msg-options.type';

/**
 * Writes a template literal with the values between its texts.
 *
 * @param strings - The texts of the template literal.
 * @param values - The values, one between two texts.
 * @returns The text.
 */
function interpolate(strings: TemplateStringsArray, values: readonly unknown[]): string {
  let text = '';
  for (let i = 0; i < strings.length; i++) {
    // A text with an escape the language does not read (`\u`) has no cooked form: its raw one is what is written
    text += strings[i] ?? strings.raw[i];
    if (i < values.length) {
      const value = values[i];
      text += value === null || value === undefined ? '' : String(value);
    }
  }

  return text;
}

/**
 * Tells whether the first argument of a call is the texts of a template literal, the tag called, or the options of the
 * message, the call giving the tag.
 *
 * @param argument - The first argument.
 * @returns `true` for the texts of a template literal.
 */
function isTemplate(argument: TemplateStringsArray | MsgOptions): argument is TemplateStringsArray {
  return Array.isArray(argument);
}

/**
 * The tag `msg(options)` gives: at runtime the options change nothing, only the build reads them.
 *
 * @param strings - The texts of the template literal.
 * @param values - The values.
 * @returns The text.
 */
function tag(strings: TemplateStringsArray, ...values: unknown[]): string {
  return interpolate(strings, values);
}

/**
 * Marks a message in code: the text of a template literal, with its interpolations. Without a build step it is the text as
 * it is written, the values written in; the build of a locale (the `i18n` option of the Vite plugin, with `@xaendar/i18n`
 * installed) replaces the whole expression with the translation of its catalog, so that the bundle holds the language and no
 * call of `msg`. `msg` never reads the `locale` signal.
 *
 * A build holding every locale (`mode: 'runtime'`) replaces it with the lookup of its translation instead, which reads the
 * `locale` signal: evaluate it where the text is read (a function, a getter, a `computed`), since one evaluated when its
 * module is loaded keeps the language of that moment, which the build reports.
 *
 * It is for the code: an expression of a template reading it is an error of the extraction and of the build. Write it in a
 * getter or a method of the component, which the template reads.
 *
 * `null` and `undefined` are written as an empty text, any other value as `String(value)`. The text is exact: no whitespace
 * is collapsed or trimmed, as a template of a component does (a code string is exactly what is written). A message is only
 * its text with its interpolations: a plural is written with `pluralCategory`, a message for each category the languages of
 * the project need, each with its own id, since forms with the same text would otherwise be one message.
 *
 * Called with an object instead of a template literal it gives the tag, with the options of the message: an id, a meaning
 * (which enters the id, to tell apart what the same text means) and a description for the translators. The options are read
 * from the code at build time, so each is a text written there.
 *
 * @example
 * msg`Hello, ${name}!`; // 'Hello, Ann!'
 * msg({ id: 'greeting', meaning: 'header', description: 'Shown after the login' })`Hello, ${name}!`;
 *
 * @param strings - The texts of the template literal.
 * @param values - Its interpolations.
 * @returns The text, the values written in.
 */
export function msg(strings: TemplateStringsArray, ...values: unknown[]): string;
/**
 * Marks a message in code, giving its options: it returns the tag the template literal of the message is written with.
 *
 * @param options - The id, the meaning and the description of the message, texts written in the code.
 * @returns The tag, which writes the text of the template literal it is called on.
 */
export function msg(options: MsgOptions): (strings: TemplateStringsArray, ...values: unknown[]) => string;
export function msg(first: TemplateStringsArray | MsgOptions, ...values: unknown[]): string | ((strings: TemplateStringsArray, ...values: unknown[]) => string) {
  return isTemplate(first) ? interpolate(first, values) : tag;
}
