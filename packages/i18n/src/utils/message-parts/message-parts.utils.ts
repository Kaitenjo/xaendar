import type { CompiledMessage } from '../../types/compiled-message.type';
import type { MessagePart } from '../../types/message-part.type';
import type { MessageValues } from '../../types/message-values.type';
import { LOADED_CATALOGS } from '../loaded-catalogs/loaded-catalogs.utils';
import { locale } from '../locale/locale.utils';
import { selectBranch, writeMessage } from '../translate-choice/translate-choice.utils';

/**
 * The parts of each message rendered so far, by the message: the object of a catalog or of {@link SOURCES}, or a text.
 *
 * N.B. Deliberate: a `@for` reads its items again after it renders them, and renders again while they differ. The parts of a
 * message are therefore made once and never change. The map holds at most the messages of the application, whose catalogs
 * stay loaded.
 */
const PARTS = /* @__PURE__ */ new Map<CompiledMessage, readonly MessagePart[]>();

/**
 * The messages of the templates read so far, by their JSON: the code holds the text, since an array written there would be
 * another one at each run (see {@link PARTS}).
 */
const SOURCES = /* @__PURE__ */ new Map<string, CompiledMessage>();

/**
 * The parts of a block that renders nothing.
 */
const NO_PARTS: readonly MessagePart[] = [];

/**
 * Gives the parts of a message.
 *
 * @param message - The message.
 * @returns The parts, always the same for a message.
 */
function partsOf(message: CompiledMessage): readonly MessagePart[] {
  let parts = PARTS.get(message);
  if (!parts) {
    const written = typeof message === 'string' ? [message] : message;
    parts = written.map((part, index): MessagePart => typeof part === 'string'
      ? { key: -1 - index, content: part }
      // An element holds nothing more than a message: a plural or a select is only the whole message, see `_choiceParts`
      : { key: part[0], content: typeof part[0] === 'number' ? part[1] as CompiledMessage | undefined ?? '' : '' });
    PARTS.set(message, parts);
  }

  return parts;
}

/**
 * Reads the message a template writes.
 *
 * @param json - The message, compiled, as JSON.
 * @returns The message, always the same for a text.
 */
function readSource(json: string): CompiledMessage {
  let source = SOURCES.get(json);
  if (source === undefined) {
    source = JSON.parse(json) as CompiledMessage;
    SOURCES.set(json, source);
  }

  return source;
}

/**
 * Gives the parts of the message of an element marked with `i18n` holding elements, in the locale of the application and in
 * the order its translation writes them, when one bundle holds every locale: the items of the `@for` rendering it. It reads
 * the {@link locale} signal, so the `@for` follows it, moving the elements.
 *
 * It is written by the compiler, not by an application.
 *
 * @param id - The id of the message.
 * @param source - The message as the template writes it, as JSON, shown when the catalog has no translation.
 * @returns The parts, always the same for a message and a locale.
 */
export function _messageParts(id: string, source: string): readonly MessagePart[] {
  return partsOf(LOADED_CATALOGS.get(locale())?.[id] ?? readSource(source));
}

/**
 * Gives the parts of the branch a `@plural` or a `@select` holding elements selects (see `_translateChoice`), as
 * {@link _messageParts} gives the ones of a message.
 *
 * It is written by the compiler, not by an application.
 *
 * @param id - The id of the message.
 * @param source - The message as the template writes it, as JSON, shown when the catalog has no translation.
 * @param value - What the block selects on.
 * @returns The parts, none for `null` and `undefined`.
 */
export function _choiceParts(id: string, source: string, value: unknown): readonly MessagePart[] {
  const branch = selectBranch(id, () => readSource(source), value);
  // A branch holding nothing has no part, not an empty text
  return branch ? partsOf(branch) : NO_PARTS;
}

/**
 * Gives the parts of what an element of a message holds, for one that holds elements in its turn.
 *
 * It is written by the compiler, not by an application.
 *
 * @param part - The element.
 * @returns The parts.
 */
export function _contentParts({ content }: MessagePart): readonly MessagePart[] {
  return partsOf(content);
}

/**
 * Gives the text of a part of a message: a text, or what an element that holds no other one holds.
 *
 * It is written by the compiler, not by an application.
 *
 * @param part - The part.
 * @param values - What gives the value of each interpolation the element holds, by the name of its placeholder.
 * @returns The text.
 */
export function _partText({ content }: MessagePart, values: MessageValues = {}): string {
  return writeMessage(content, values);
}
