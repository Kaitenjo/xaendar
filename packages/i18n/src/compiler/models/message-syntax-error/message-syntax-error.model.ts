/**
 * The error of a message that is not written in the format of the catalogs (see `parseMessage`).
 */
export class MessageSyntaxError extends Error {
  /**
   * Creates the error.
   *
   * @param id - The id of the message, `undefined` when it has none.
   * @param column - The column of the message the problem is at, from 1.
   * @param detail - What is wrong and how to write it, with an example.
   */
  constructor(public readonly id: string | undefined, public readonly column: number, public readonly detail: string) {
    super(`${id === undefined ? 'The message' : `The message "${id}"`} is not valid at column ${column}: ${detail}`);
    this.name = 'MessageSyntaxError';
  }
}
