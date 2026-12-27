import type { CompiledMessage } from '../../types/compiled-message.type';
import type { CompiledPart } from '../../types/compiled-part.type';
import type { MessageValues } from '../../types/message-values.type';
import { LOADED_CATALOGS } from '../loaded-catalogs/loaded-catalogs.utils';
import { locale } from '../locale/locale.utils';
import { writeMessage } from '../translate-choice/translate-choice.utils';

/**
 * Splits a message at the start and at the end of each of its elements.
 *
 * N.B. `splitMessageTexts` of the compiler gives the positions the code writes: change them together.
 *
 * @param message - The message.
 * @param texts - The texts found so far, the last one being written.
 * @returns The texts, one more than the tags.
 */
function splitTexts(message: CompiledMessage, texts: CompiledPart[][] = [[]]): CompiledPart[][] {
  const parts = typeof message === 'string' ? [message] : message;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (typeof part[0] === 'number') {
      texts.push([]);
      splitTexts((part[1] ?? '') as CompiledMessage, texts);
      texts.push([]);
    } else {
      texts[texts.length - 1].push(part);
    }
  }

  return texts;
}

/**
 * Gives one of the texts around and inside the elements of a message, in the locale of the application, when one bundle holds
 * every locale and each language writes the elements in the same places: the template then holds them, and only the texts
 * change. It reads the {@link locale} signal, so the binding follows it.
 *
 * It is written by the compiler, not by an application.
 *
 * @param id - The id of the message.
 * @param position - Which text: how many tags of elements are written before it.
 * @param source - The text as the template writes it, shown when the catalog has no translation.
 * @param values - What gives the value of each interpolation, by the name of its placeholder.
 * @returns The text.
 */
export function _messageText(id: string, position: number, source: CompiledMessage, values: MessageValues = {}): string {
  const translation = LOADED_CATALOGS.get(locale())?.[id];
  // Split at each reading: a message is short, and read again only when the locale or a value changes
  return writeMessage(translation === undefined ? source : splitTexts(translation)[position] ?? source, values);
}
