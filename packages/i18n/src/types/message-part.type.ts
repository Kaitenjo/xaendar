import type { CompiledMessage } from './compiled-message.type';

/**
 * A part of a message as the code compiled for a message holding elements renders it, a row of a `@for` over the parts of
 * the message in the locale of the application.
 */
export type MessagePart = {
  /**
   * What tells the part from the others of the message, and what it is: the number of an element, the name of the
   * placeholder of an interpolation (which a message may write more than once), or a negative number, its position, for a
   * text. The elements and the interpolations a translation writes elsewhere are moved by it, never rendered again.
   */
  readonly key: number | string;
  /**
   * The text, or what the element holds: an empty text for an interpolation and for an element that holds nothing.
   */
  readonly content: CompiledMessage;
};
