import type { CompiledMessage } from '../../types/compiled-message.type';
import type { CompiledPart } from '../../types/compiled-part.type';
import type { MessageValues } from '../../types/message-values.type';
import { LOADED_CATALOGS } from '../loaded-catalogs/loaded-catalogs.utils';
import { locale } from '../locale/locale.utils';
import { pluralCategory } from '../plural-category/plural-category.utils';

/**
 * The plural or select a message of a block is.
 */
type Choice = Extract<CompiledPart, readonly [string, 0 | 1, unknown]>;

/**
 * Selects the branch of a `@plural` or a `@select` in the locale of the application, reading the {@link locale} signal once,
 * as the block of a build in one locale does (see {@link labelOf}).
 *
 * @param id - The id of the message.
 * @param read - Gives the message as the template writes it, called only when the catalog has no translation.
 * @param value - What the block selects on.
 * @returns The message of the branch, `undefined` for `null` and `undefined`, which render nothing.
 */
export function selectBranch(id: string, read: () => CompiledMessage, value: unknown): CompiledMessage | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  const tag = locale();
  const [choice] = (LOADED_CATALOGS.get(tag)?.[id] ?? read()) as readonly [Choice];
  return choice[2][labelOf(choice, value, tag)];
}

/**
 * Tells which branch a value selects: the one of the value itself, strictly equal (`=0` of a plural, the key of a select),
 * then for a plural the one of its category in the locale, else `other`, which every message has.
 *
 * @param choice - The plural or select.
 * @param value - The value.
 * @param tag - The locale.
 * @returns The label of the branch.
 */
function labelOf([, select, branches]: Choice, value: unknown, tag: string): string {
  const exact = select ? String(value) : `=${value}`;
  if (typeof value === (select ? 'string' : 'number') && Object.hasOwn(branches, exact)) {
    return exact;
  }

  const category = select ? 'other' : pluralCategory(value as number, { locale: tag });
  return Object.hasOwn(branches, category) ? category : 'other';
}

/**
 * Writes the text of a message, asking the value of each placeholder where it is written: `null` and `undefined` are an empty
 * text, any other one `String(value)`, as an interpolation of a template. An element is written as nothing.
 *
 * @param message - The message.
 * @param values - What gives the values.
 * @returns The text.
 */
export function writeMessage(message: CompiledMessage, values: MessageValues): string {
  if (typeof message === 'string') {
    return message;
  }

  let text = '';
  for (let i = 0; i < message.length; i++) {
    const part = message[i];
    text += typeof part === 'string' ? part : String(values[part[0]]?.() ?? '');
  }

  return text;
}

/**
 * Gives the text of a `@plural` or a `@select` whose branches hold no element, in the locale of the application, when one
 * bundle holds every locale: an empty text for `null` and `undefined`. It reads the {@link locale} signal, so the binding
 * follows it, and evaluates the interpolations of the branch selected only.
 *
 * It is written by the compiler, not by an application.
 *
 * @param id - The id of the message.
 * @param source - The message as the template writes it, shown when the catalog has no translation.
 * @param value - What the block selects on.
 * @param values - What gives the value of each interpolation, by the name of its placeholder.
 * @returns The text.
 */
export function _translateChoice(id: string, source: CompiledMessage, value: unknown, values: MessageValues = {}): string {
  return writeMessage(selectBranch(id, () => source, value) ?? '', values);
}
