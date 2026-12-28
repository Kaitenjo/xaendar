import type { CompiledCatalog } from '../../types/compiled-catalog.type';
import type { CompiledMessage } from '../../types/compiled-message.type';
import { LOADED_CATALOGS } from '../loaded-catalogs/loaded-catalogs.utils';
import { locale } from '../locale/locale.utils';

/**
 * Lists the placeholders of a message, in the order they are written.
 *
 * @param message - The message.
 * @returns Their names.
 */
function namesOf(message: CompiledMessage): readonly unknown[] {
  return typeof message === 'string' ? [] : message.filter(part => typeof part !== 'string').map(part => part[0]);
}

/**
 * Writes the text of a message, the values in place of its placeholders: `null` and `undefined` as an empty text, any other
 * one as `String(value)`, as `msg` does without a build.
 *
 * A message writing the placeholders in the order of its source takes the values in that order, each its own, also two
 * written alike (`${next()} ${next()}`); any other one takes for a placeholder the first value written for it.
 *
 * @param message - The message to write.
 * @param source - The message as the code writes it, whose placeholders the values are of.
 * @param values - The values.
 * @returns The text.
 */
function write(message: CompiledMessage, source: CompiledMessage, values: readonly unknown[]): string {
  if (typeof message === 'string') {
    return message;
  }

  const names = namesOf(source);
  const written = namesOf(message);
  const inOrder = written.length === names.length && written.every((name, index) => name === names[index]);
  let text = '';
  let index = 0;
  for (let i = 0; i < message.length; i++) {
    const part = message[i];
    text += typeof part === 'string' ? part : String(values[inOrder ? index++ : names.indexOf(part[0])] ?? '');
  }

  return text;
}

/**
 * Gives the catalog of the locale of the application, reading the {@link locale} signal once.
 *
 * @returns The catalog, `undefined` for the source locale, or before `startI18n`.
 */
function currentCatalog(): CompiledCatalog | undefined {
  return LOADED_CATALOGS.get(locale());
}

/**
 * Gives the text of a message of a template in the locale of the application, as the template renders it, its whitespace
 * collapsed: what the code compiled for an attribute marked with `i18n.<attribute>` reads, when one bundle holds every
 * locale. It reads the {@link locale} signal, so the binding follows it.
 *
 * It is written by the compiler, not by an application.
 *
 * @param id - The id of the message.
 * @param source - The message as the template writes it, shown when the catalog has no translation.
 * @param values - The values of its interpolations, in the order the template writes them.
 * @returns The text.
 */
export function _translate(id: string, source: CompiledMessage, values: readonly unknown[] = []): string {
  return write(currentCatalog()?.[id] ?? source, source, values);
}

/**
 * Gives the text of a message of code in the locale of the application, exactly as its catalog writes it: what a
 * ``msg`…` `` becomes when one bundle holds every locale (see {@link _translate}). It reads the {@link locale} signal,
 * so what reads the text follows it.
 *
 * It is written by the compiler, not by an application.
 *
 * @param id - The id of the message.
 * @param source - The message as the code writes it, given when the catalog has no translation.
 * @param values - The values of its interpolations, in the order the code writes them.
 * @returns The text.
 */
export function _translateExact(id: string, source: CompiledMessage, values: readonly unknown[] = []): string {
  const catalog = currentCatalog();
  // The entry of its own, only for a text whose whitespace a template would change (see `CompiledCatalog`)
  return write(catalog?.[`${id}=`] ?? catalog?.[id] ?? source, source, values);
}
